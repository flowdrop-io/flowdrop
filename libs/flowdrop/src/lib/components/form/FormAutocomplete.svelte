<!--
  @component
  A text input with suggestions fetched from a URL as the person types, for one value or several (shown as removable tags).

  **Use it for** values that come from a server list, such as users or content types.
  **Not for** a short fixed list (use `FormSelect`).

  Features:
  - Single or multiple selection support
  - Selected values displayed as removable tags with light blue background
  - Debounced fetching on input
  - Optional fetch on focus
  - Loading state indicator
  - Keyboard navigation (arrow keys, enter, escape, backspace to remove)
  - Click-away to close dropdown
  - Response mapping with labelField/valueField
  - Error handling with retry
  - Full accessibility support (ARIA combobox pattern)
  
  Usage:
  - For single selection: autocomplete.multiple = false (default)
  - For multiple selection: autocomplete.multiple = true
  - Selected values appear as tags with "x" button to remove
-->

<script lang="ts" module>
  import type { FieldOption as LookupOption } from './types.js';

  /** `valueParam` lookups sent at the same time by one field. */
  const VALUE_LOOKUP_CONCURRENCY = 4;
  /** How long a `valueParam` answer is reused, and how many are kept. */
  const VALUE_LOOKUP_TTL_MS = 5 * 60_000;
  const VALUE_LOOKUP_CACHE_MAX = 500;

  type LookupCache = Map<string, { at: number; options: LookupOption[] }>;

  /**
   * `valueParam` answers per FlowDrop instance, keyed by the resolved request
   * URL (which carries the parameter, the value and the dependency values). A
   * WeakMap on the instance object, so the cache lives as long as the instance
   * and a field that is remounted (node reselected, panel reopened) does not
   * ask again. A field outside any instance has no such home and keeps its
   * answers only for its own lifetime.
   */
  const lookupCaches = new WeakMap<object, LookupCache>();

  function lookupCacheFor(instance: object | undefined): LookupCache {
    if (!instance) return new Map();
    let cache = lookupCaches.get(instance);
    if (!cache) {
      cache = new Map();
      lookupCaches.set(instance, cache);
    }
    return cache;
  }
</script>

<script lang="ts">
  import { getContext, onMount, untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { isBaseRelative, resolveAutocompleteUrl } from '$lib/utils/apiUrl.js';
  import { FLOWDROP_INSTANCE_KEY } from '$lib/stores/getInstance.svelte.js';
  import type { FlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
  import Icon from '../../icons/Icon.svelte';
  import type { AutocompleteConfig, AuthProvider } from '$lib/types/index.js';
  import type { FieldOption } from './types.js';
  import { authenticatedFetch } from '$lib/utils/fetchWithAuth.js';
  import { logger } from '../../utils/logger.js';
  import { m } from '$lib/messages/index.js';

  /**
   * Props interface for FormAutocomplete component
   */
  interface Props {
    /** Field identifier */
    id: string;
    /** Current selected value (string for single, string[] for multiple) */
    value: string | string[];
    /** Autocomplete configuration */
    autocomplete: AutocompleteConfig;
    /** Whether the field is required */
    required?: boolean;
    /** Placeholder text */
    placeholder?: string;
    /** Whether the field is disabled */
    disabled?: boolean;
    /** ARIA description ID */
    ariaDescribedBy?: string;
    /** Callback when value changes */
    onChange: (value: string | string[]) => void;
  }

  let {
    id,
    value = '',
    autocomplete,
    required = false,
    placeholder = '',
    disabled = false,
    ariaDescribedBy,
    onChange
  }: Props = $props();

  // Get AuthProvider and baseUrl from context via getter functions
  // This pattern ensures we always get the current value, even if props change after mount
  const getAuthProvider = getContext<(() => AuthProvider | undefined) | undefined>(
    'flowdrop:getAuthProvider'
  );
  const getBaseUrl = getContext<(() => string) | undefined>('flowdrop:getBaseUrl');
  const getFormValues = getContext<(() => Record<string, unknown>) | undefined>(
    'flowdrop:getFormValues'
  );
  // The API base comes from the instance, so it is the same in every form
  // (config panel, SchemaForm, interrupt prompts). Read the context directly,
  // not via getInstance(): this field is also exported on its own, and without
  // an instance it should just have no base, not throw during SSR.
  const fd = getContext<FlowDropInstance | undefined>(FLOWDROP_INSTANCE_KEY);
  // The URL last logged as refused / as missing a base: a field whose
  // `autocomplete.url` changes logs again for the new one.
  let warnedNoApiBaseFor: string | null = null;
  let loggedRefusedFor: string | null = null;

  // Hoist the autocomplete branch — seven reads in the template, one inside
  // an {#each tag} loop. One getter walk per render.
  const t = $derived(m().form.autocomplete);

  // Configuration with defaults
  const queryParam = $derived(autocomplete.queryParam ?? 'q');
  const minChars = $derived(autocomplete.minChars ?? 0);
  const debounceMs = $derived(autocomplete.debounceMs ?? 300);
  const fetchOnFocus = $derived(autocomplete.fetchOnFocus ?? false);
  const labelField = $derived(autocomplete.labelField ?? 'label');
  const valueField = $derived(autocomplete.valueField ?? 'value');
  const allowFreeText = $derived(autocomplete.allowFreeText ?? false);
  const multiple = $derived(autocomplete.multiple ?? false);
  const params = $derived(autocomplete.params ?? {});
  const valueParam = $derived(autocomplete.valueParam || undefined);

  /** Each request (a fetch attempt) is cut off after this long. */
  const REQUEST_TIMEOUT_MS = 5000;

  // Component state
  let inputElement: HTMLInputElement | undefined = $state(undefined);
  let containerElement: HTMLDivElement | undefined = $state(undefined);
  let popoverElement: HTMLDivElement | undefined = $state(undefined);
  let inputValue = $state('');
  let suggestions = $state<FieldOption[]>([]);
  let isOpen = $state(false);
  let isLoading = $state(false);
  let error = $state<string | null>(null);
  let highlightedIndex = $state(-1);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let abortController: AbortController | null = null;
  // The label lookup's own request, and the key of the last one sent (see
  // lookupLabels and the effect that calls it).
  let labelController: AbortController | null = null;
  let labelLookupKey = '';
  // With `valueParam`: one request per value, so each has its own controller
  // (and timeout); `lookedUp` holds the values already asked for, so one the
  // endpoint does not know is not asked again.
  const valueControllers = new Set<AbortController>();
  const lookedUp = new Set<string>();
  // Values typed into this field rather than loaded from outside; no endpoint
  // has a label for them, so the label lookup skips them.
  const typed = new Set<string>();

  // Popover positioning style
  let popoverStyle = $state('');

  // Cache of value-to-label mappings for selected items
  const labelCache = new SvelteMap<string, string>();

  // Resolved values for each param dependency: { paramName -> currentFieldValue }
  // Used both in buildUrl (appending to query) and in the dep-change effect.
  const depParamValues = $derived.by(() => {
    const all = getFormValues?.() ?? {};
    const result: Record<string, string> = {};
    for (const [paramName, fieldName] of Object.entries(params)) {
      const val = all[fieldName];
      if (val !== undefined && val !== '') result[paramName] = String(val);
    }
    return result;
  });

  // Stable fingerprint — any change triggers selection clearing.
  // JSON.stringify gives a canonical string without null-byte ambiguity.
  const depFingerprint = $derived(JSON.stringify(depParamValues));
  // intentional initial snapshot; the effect below tracks subsequent changes
  // svelte-ignore state_referenced_locally
  let prevDepFingerprint = depFingerprint;

  $effect(() => {
    if (Object.keys(params).length > 0 && !getFormValues) {
      logger.warn(
        '[FormAutocomplete] `params` is configured but no flowdrop:getFormValues context ' +
          'was found. Dependent field values will not be passed to the autocomplete URL. ' +
          'Ensure this component is rendered inside ConfigForm or SchemaForm.'
      );
    }
  });

  // Generate unique IDs for accessibility
  // id prop never changes
  // svelte-ignore state_referenced_locally
  const listboxId = `${id}-listbox`;
  const getOptionId = (index: number): string => `${id}-option-${index}`;

  /**
   * Get the selected values as an array (normalizes single/multiple)
   */
  const selectedValues = $derived<string[]>(
    multiple
      ? Array.isArray(value)
        ? value
        : value
          ? [String(value)]
          : []
      : value
        ? [String(value)]
        : []
  );

  /**
   * Check if a value is selected
   */
  function isSelected(optionValue: string): boolean {
    return selectedValues.includes(optionValue);
  }

  /**
   * Get display label for a selected value
   */
  function getDisplayLabel(val: string): string {
    // Every fetched suggestion and every pick lands in the cache.
    return labelCache.get(val) ?? val;
  }

  /**
   * GET a URL through `authenticatedFetch`. Whichever provider is used (the
   * form's, or the instance's where the form has none, as in interrupt forms)
   * gets the same rule there: its headers go only to the page's own origin or
   * under the API base. A provider the form was given goes with the `baseUrl`
   * the form was given (a host's SchemaForm on its own API), else the
   * instance's base; the instance's provider only ever goes under the
   * instance's base. Each attempt, including the retry after a 401, has its
   * own timeout.
   */
  function get(requestUrl: string, signal: AbortSignal): Promise<Response> {
    const fromForm = getAuthProvider?.();
    const instanceBase = fd?.api.config?.baseUrl;
    return authenticatedFetch(
      requestUrl,
      { method: 'GET', signal },
      {
        urlSource: 'backend-supplied',
        authProvider: fromForm ?? fd?.api.authProvider,
        apiBase: fromForm ? getBaseUrl?.() || instanceBase : instanceBase,
        timeoutMs: REQUEST_TIMEOUT_MS
      }
    );
  }

  /**
   * Build the full URL for fetching suggestions
   * @param query - The search query
   * @param param - Name of the query parameter that carries `query`
   * @returns Full URL with query parameter, or null when the configured URL
   *   is refused (logged once per field)
   */
  function buildUrl(query: string, param: string = queryParam): string | null {
    // A URL without a leading slash resolves against SchemaForm's `baseUrl`
    // prop when one is given, else the instance's API base. The prop also goes
    // in front of `/path` URLs.
    const apiBase = fd?.api.config?.baseUrl ?? '';
    const prefix = getBaseUrl?.() ?? '';
    const raw = autocomplete.url;
    const url = resolveAutocompleteUrl(raw, apiBase, prefix);
    if (url === null) {
      if (loggedRefusedFor !== raw) {
        loggedRefusedFor = raw;
        logger.error(
          `[FormAutocomplete] Refusing autocomplete URL "${raw}"; nothing is fetched. See "How url is resolved" in the config schema guide for the URL forms that are accepted.`
        );
      }
      return null;
    }
    if (!apiBase && !prefix && warnedNoApiBaseFor !== raw && isBaseRelative(raw)) {
      warnedNoApiBaseFor = raw;
      logger.warn(
        `[FormAutocomplete] "${raw}" is relative to the API base, but no endpointConfig.baseUrl is set; using it as given.`
      );
    }

    // The parameters go before any `#fragment`, which the request never sends.
    const hashAt = url.indexOf('#');
    const path = hashAt === -1 ? url : url.slice(0, hashAt);
    const separator = path.includes('?') ? '&' : '?';
    let fullUrl = `${path}${separator}${encodeURIComponent(param)}=${encodeURIComponent(query)}`;

    for (const [paramName, val] of Object.entries(depParamValues)) {
      fullUrl += `&${encodeURIComponent(paramName)}=${encodeURIComponent(val)}`;
    }

    return fullUrl;
  }

  /**
   * Map API response to FieldOption array
   * @param data - Response data from API
   * @returns Array of FieldOption objects
   */
  function mapResponse(data: unknown): FieldOption[] {
    if (!Array.isArray(data)) {
      logger.warn('[FormAutocomplete] Response is not an array:', data);
      return [];
    }

    return data.map((item: Record<string, unknown>) => ({
      label: String(item[labelField] ?? item[valueField] ?? ''),
      value: String(item[valueField] ?? '')
    }));
  }

  /**
   * Fetch suggestions from the callback URL
   * @param query - The search query
   */
  async function fetchSuggestions(query: string): Promise<void> {
    // Cancel any pending request
    if (abortController) {
      abortController.abort();
    }

    // Check minimum characters requirement
    if (query.length < minChars && query.length > 0) {
      suggestions = [];
      return;
    }

    const requestUrl = buildUrl(query);
    if (requestUrl === null) {
      suggestions = [];
      error = t.invalidUrl;
      return;
    }

    isLoading = true;
    error = null;
    // Capture in a local const so the fetch signal and the cleanup below
    // always reference the same controller, even if a new request starts.
    const controller = new AbortController();
    abortController = controller;

    try {
      const response = await get(requestUrl, controller.signal);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      // A newer request (or a dependency change) superseded this one.
      if (controller.signal.aborted) return;
      const mapped = mapResponse(data);

      // Update label cache with fetched suggestions
      mapped.forEach((opt) => {
        labelCache.set(opt.value, opt.label);
      });

      suggestions = mapped;
      highlightedIndex = -1;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        // Request was cancelled, ignore
        return;
      }
      logger.error('[FormAutocomplete] Fetch error:', err);
      error =
        err instanceof Error
          ? err.name === 'TimeoutError'
            ? t.timedOut
            : err.message
          : 'Failed to fetch suggestions';
      suggestions = [];
    } finally {
      // An aborted request settles after its replacement started; the loading
      // state and controller belong to that replacement then.
      if (abortController === controller) {
        isLoading = false;
        abortController = null;
      }
    }
  }

  /**
   * Debounced fetch for input changes
   * @param query - The search query
   */
  function debouncedFetch(query: string): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      fetchSuggestions(query);
    }, debounceMs);
  }

  /**
   * Handle input value changes
   * @param event - Input event
   */
  function handleInput(event: Event): void {
    const target = event.currentTarget as HTMLInputElement;
    inputValue = target.value;

    // Open dropdown
    showDropdown();

    // Free-text single mode commits on intent signals (Enter, blur, option select),
    // NOT per keystroke — see issue #32. Treating the search-box text as the field's
    // committed value pollutes the parent form's edits buffer and history.

    // Fetch suggestions with debounce
    debouncedFetch(inputValue);
  }

  /**
   * Handle input focus
   */
  function handleFocus(): void {
    if (fetchOnFocus && suggestions.length === 0 && !isLoading) {
      fetchSuggestions(inputValue);
    }
    showDropdown();
  }

  /**
   * Handle input blur
   * Delayed to allow click events on options to fire first
   */
  function handleBlur(): void {
    setTimeout(() => {
      hideDropdown();

      // When dependent params are configured, the suggestion list is bound to the
      // current values of sibling fields. Clear it on blur so that fetchOnFocus
      // always re-fetches with the current dep values rather than showing stale results.
      if (Object.keys(params).length > 0) {
        suggestions = [];
      }

      // If not allowFreeText and single mode, validate the input
      if (!allowFreeText && !multiple && inputValue !== '') {
        const currentVal = selectedValues;
        const matchingSuggestion = suggestions.find(
          (s) => s.value === currentVal[0] || s.label.toLowerCase() === inputValue.toLowerCase()
        );
        if (!matchingSuggestion && currentVal.length === 0) {
          inputValue = '';
        }
      }

      // Free-text single mode — commit on blur if the user typed something
      // that differs from the current value. An empty inputValue is just the
      // resting state of the search box (the value lives in the chip), so it
      // is NOT an intent signal; clearing happens via the X button or
      // Backspace-on-empty. Replaces the per-keystroke commit dropped from
      // handleInput; see issue #32.
      if (allowFreeText && !multiple && inputValue !== '') {
        commitFreeText(inputValue);
      }
    }, 200);
  }

  /**
   * Commit text the user typed as a value (free-text mode). Adds it in
   * multiple mode unless already selected; replaces the value in single mode
   * unless unchanged.
   * @param text - The typed text
   */
  function commitFreeText(text: string): void {
    typed.add(text);
    if (multiple) {
      if (!selectedValues.includes(text)) onChange([...selectedValues, text]);
    } else if (text !== (selectedValues[0] ?? '')) {
      onChange(text);
    }
  }

  /**
   * Handle option selection
   * @param option - Selected option
   */
  function selectOption(option: FieldOption): void {
    // Update label cache
    labelCache.set(option.value, option.label);

    if (multiple) {
      const current = selectedValues;
      if (current.includes(option.value)) {
        // Remove if already selected
        const newValues = current.filter((v) => v !== option.value);
        onChange(newValues);
      } else {
        // Add to selection
        const newValues = [...current, option.value];
        onChange(newValues);
      }
      // Clear input and keep dropdown open for more selections
      inputValue = '';
      inputElement?.focus();
    } else {
      // Single selection mode
      inputValue = '';
      onChange(option.value);
      hideDropdown();
    }
    highlightedIndex = -1;
  }

  /**
   * Remove a selected tag
   * @param valueToRemove - The value to remove
   */
  function removeTag(valueToRemove: string): void {
    if (disabled) return;

    if (multiple) {
      const current = selectedValues;
      const newValues = current.filter((v) => v !== valueToRemove);
      onChange(newValues);
    } else {
      onChange('');
    }
    inputElement?.focus();
  }

  /**
   * Handle keyboard navigation
   * @param event - Keyboard event
   */
  function handleKeydown(event: KeyboardEvent): void {
    // Handle backspace to remove last tag in multiple mode
    if (event.key === 'Backspace' && inputValue === '' && selectedValues.length > 0) {
      event.preventDefault();
      const current = selectedValues;
      if (multiple) {
        const newValues = current.slice(0, -1);
        onChange(newValues);
      } else {
        onChange('');
      }
      return;
    }

    if (!isOpen && event.key !== 'ArrowDown' && event.key !== 'Enter') {
      return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!isOpen) {
          showDropdown();
          if (fetchOnFocus && suggestions.length === 0) {
            fetchSuggestions(inputValue);
          }
        } else {
          highlightedIndex = Math.min(highlightedIndex + 1, suggestions.length - 1);
        }
        break;

      case 'ArrowUp':
        event.preventDefault();
        highlightedIndex = Math.max(highlightedIndex - 1, -1);
        break;

      case 'Enter':
        event.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
          selectOption(suggestions[highlightedIndex]);
        } else if (allowFreeText && inputValue !== '') {
          commitFreeText(inputValue);
          if (multiple) {
            inputValue = '';
          } else {
            hideDropdown();
          }
        }
        break;

      case 'Escape':
        event.preventDefault();
        hideDropdown();
        highlightedIndex = -1;
        break;

      case 'Tab':
        // Allow tab to close dropdown naturally
        hideDropdown();
        break;
    }
  }

  /**
   * Retry failed fetch
   */
  function handleRetry(): void {
    error = null;
    fetchSuggestions(inputValue);
  }

  /**
   * Clear all selections
   */
  function handleClearAll(): void {
    inputValue = '';
    onChange(multiple ? [] : '');
    suggestions = [];
    inputElement?.focus();
  }

  /**
   * Calculate popover position relative to viewport
   * Popover API renders in top layer, bypassing all stacking contexts
   */
  function updatePopoverPosition(): void {
    if (!containerElement) return;

    const rect = containerElement.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const maxDropdownHeight = 240; // 15rem in pixels approximately
    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;

    const left = rect.left;
    const width = rect.width;

    if (spaceBelow < maxDropdownHeight && spaceAbove > spaceBelow) {
      // Position above the input
      const bottom = viewportHeight - rect.top + 4;
      const maxHeight = Math.min(spaceAbove - 8, maxDropdownHeight);
      popoverStyle = `bottom: ${bottom}px; left: ${left}px; width: ${width}px; max-height: ${maxHeight}px;`;
    } else {
      // Position below the input (default)
      const top = rect.bottom + 4;
      const maxHeight = Math.min(spaceBelow - 8, maxDropdownHeight);
      popoverStyle = `top: ${top}px; left: ${left}px; width: ${width}px; max-height: ${maxHeight}px;`;
    }
  }

  /**
   * Show the popover dropdown
   */
  function showDropdown(): void {
    if (!popoverElement || disabled) return;

    updatePopoverPosition();

    try {
      popoverElement.showPopover();
      isOpen = true;
    } catch {
      // Fallback for browsers without popover support - just set isOpen
      isOpen = true;
    }
  }

  /**
   * Hide the popover dropdown
   */
  function hideDropdown(): void {
    if (!popoverElement) return;

    try {
      popoverElement.hidePopover();
    } catch {
      // Fallback for browsers without popover support
    }
    isOpen = false;
  }

  /**
   * Effect to update popover position on scroll/resize when open
   */
  $effect(() => {
    if (isOpen && containerElement) {
      const handlePositionUpdate = (): void => {
        updatePopoverPosition();
      };

      window.addEventListener('scroll', handlePositionUpdate, true);
      window.addEventListener('resize', handlePositionUpdate);

      return () => {
        window.removeEventListener('scroll', handlePositionUpdate, true);
        window.removeEventListener('resize', handlePositionUpdate);
      };
    }
  });

  $effect(() => {
    const current = depFingerprint;
    if (current === prevDepFingerprint) return;
    prevDepFingerprint = current;
    // A dependency field changed — abort any in-flight fetch and invalidate
    // cached suggestions/labels (they were keyed by the previous dependency
    // values). Do NOT clear this field's value here: that policy lives in the
    // parent form's handleFieldChange so it only fires on user-driven changes,
    // not on undo/redo, programmatic resets, or collaborative edits (#33).
    abortController?.abort();
    labelController?.abort();
    abortValueLookups();
    suggestions = [];
    labelCache.clear();
    // The cleared labels need a new lookup, even for a key looked up before.
    labelLookupKey = '';
    lookedUp.clear();
  });

  /**
   * Look up labels for values the cache does not know, with the empty query
   * the field would send on focus. Its own request: it never touches the
   * suggestions, the loading state or the error, so it cannot disturb a
   * search the user is running, and a search cannot cancel it.
   */
  async function lookupLabels(): Promise<void> {
    labelController?.abort();
    const requestUrl = buildUrl('');
    if (requestUrl === null) return;
    const controller = new AbortController();
    labelController = controller;
    const fingerprint = depFingerprint;
    try {
      const response = await get(requestUrl, controller.signal);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      const mapped = mapResponse(await response.json());
      // Labels fetched for other dependency values would be wrong now.
      if (controller.signal.aborted || fingerprint !== depFingerprint) return;
      for (const opt of mapped) labelCache.set(opt.value, opt.label);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      logger.warn('[FormAutocomplete] Label lookup failed:', err);
    } finally {
      if (labelController === controller) labelController = null;
    }
  }

  function abortValueLookups(): void {
    for (const controller of valueControllers) controller.abort();
    valueControllers.clear();
  }

  /**
   * With `valueParam`: ask the endpoint for each value's own option
   * (`url?{valueParam}=<value>`), one request per value, at most
   * {@link VALUE_LOOKUP_CONCURRENCY} at a time. Every label in an answer is
   * cached, not only the one for the value asked for. An empty or unrelated
   * answer leaves the raw value shown. A request that fails (not an abort)
   * is forgotten, so a later run of the effect (a changed value, a remount)
   * asks again. Answers are also kept per instance (see `lookupCacheFor`), so a
   * remounted field does not ask again. Same URL resolution, auth, timeout and
   * abort rules as the field's other requests.
   */
  async function lookupValueLabels(values: string[]): Promise<void> {
    const name = valueParam;
    if (!name) return;
    const fingerprint = depFingerprint;
    const answers = lookupCacheFor(fd);
    const queue = [...values];

    async function lookupOne(val: string): Promise<void> {
      const requestUrl = buildUrl(val, name!);
      if (requestUrl === null) return;
      const cached = answers.get(requestUrl);
      if (cached && Date.now() - cached.at < VALUE_LOOKUP_TTL_MS) {
        applyAnswer(val, cached.options);
        return;
      }
      const controller = new AbortController();
      valueControllers.add(controller);
      try {
        const response = await get(requestUrl, controller.signal);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
        const mapped = mapResponse(await response.json());
        if (controller.signal.aborted || fingerprint !== depFingerprint) return;
        if (answers.size >= VALUE_LOOKUP_CACHE_MAX) answers.clear();
        answers.set(requestUrl, { at: Date.now(), options: mapped });
        applyAnswer(val, mapped);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        lookedUp.delete(val);
        logger.warn('[FormAutocomplete] Label lookup failed:', err);
      } finally {
        valueControllers.delete(controller);
      }
    }

    /** Cache every label in the answer; the asked-for value needs a match. */
    function applyAnswer(val: string, options: FieldOption[]): void {
      for (const opt of options) {
        if (opt.value === val || !labelCache.has(opt.value)) labelCache.set(opt.value, opt.label);
      }
    }

    async function worker(): Promise<void> {
      for (let val = queue.shift(); val !== undefined; val = queue.shift()) {
        if (fingerprint !== depFingerprint) return;
        await lookupOne(val);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(VALUE_LOOKUP_CONCURRENCY, queue.length) }, worker)
    );
  }

  // With `valueParam`, each value without a label is looked up once, whether
  // or not the field fetches on focus.
  $effect(() => {
    if (!valueParam) return;
    const missing = selectedValues.filter(
      (val) => !labelCache.has(val) && !typed.has(val) && !lookedUp.has(val)
    );
    if (missing.length === 0) return;
    for (const val of missing) lookedUp.add(val);
    untrack(() => lookupValueLabels(missing));
  });

  // Labels are otherwise only learned from suggestions, so a preloaded value
  // (form open, undo, external edit) would show its raw value until the user
  // focuses the field. When the config allows an empty query, look the labels
  // up once per set of unknown values and dependency values, so a value the
  // endpoint does not return is not retried in a loop.
  $effect(() => {
    if (valueParam || !fetchOnFocus || minChars > 0) return;
    const missing = selectedValues.filter((val) => !labelCache.has(val) && !typed.has(val));
    if (missing.length === 0) return;
    const key = `${depFingerprint}|${missing.join('\u0000')}`;
    if (key === labelLookupKey) return;
    labelLookupKey = key;
    untrack(() => lookupLabels());
  });

  /**
   * Cleanup on unmount
   */
  onMount(() => {
    return () => {
      // Cleanup debounce timer
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      // Cleanup abort controller
      if (abortController) {
        abortController.abort();
      }
      labelController?.abort();
      abortValueLookups();
    };
  });
</script>

<div
  bind:this={containerElement}
  class="form-autocomplete"
  class:form-autocomplete--disabled={disabled}
  class:form-autocomplete--multiple={multiple}
  class:form-autocomplete--has-value={selectedValues.length > 0}
>
  <!-- Main input container styled like a textfield/textarea -->
  <!-- role="presentation"; keyboard interaction is handled by the <input> inside -->
  <div
    class="form-autocomplete__field"
    class:form-autocomplete__field--focused={isOpen}
    onclick={() => inputElement?.focus()}
    role="presentation"
  >
    <!-- Selected tags -->
    {#if selectedValues.length > 0}
      <div class="form-autocomplete__tags">
        {#each selectedValues as selectedVal (selectedVal)}
          <span class="form-autocomplete__tag">
            <span class="form-autocomplete__tag-label">{getDisplayLabel(selectedVal)}</span>
            {#if !disabled}
              <button
                type="button"
                class="form-autocomplete__tag-remove"
                aria-label={t.removeTag({
                  label: getDisplayLabel(selectedVal)
                })}
                onclick={(e) => {
                  e.stopPropagation();
                  removeTag(selectedVal);
                }}
                tabindex={-1}
              >
                <Icon icon="heroicons:x-mark" />
              </button>
            {/if}
          </span>
        {/each}
      </div>
    {/if}

    <!-- Input area -->
    <div class="form-autocomplete__input-area">
      <input
        bind:this={inputElement}
        type="text"
        {id}
        class="form-autocomplete__input"
        value={inputValue}
        placeholder={selectedValues.length === 0 ? placeholder : ''}
        {disabled}
        aria-required={required}
        aria-describedby={ariaDescribedBy}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={highlightedIndex >= 0 ? getOptionId(highlightedIndex) : undefined}
        aria-autocomplete="list"
        autocomplete="off"
        oninput={handleInput}
        onfocus={handleFocus}
        onblur={handleBlur}
        onkeydown={handleKeydown}
      />
    </div>

    <!-- Status icons -->
    <div class="form-autocomplete__icons">
      {#if isLoading}
        <span class="form-autocomplete__spinner" aria-label={t.loading}>
          <Icon icon="heroicons:arrow-path" />
        </span>
      {:else if selectedValues.length > 0 && !disabled}
        <button
          type="button"
          class="form-autocomplete__clear"
          aria-label={t.clearAll}
          onclick={(e) => {
            e.stopPropagation();
            handleClearAll();
          }}
          tabindex={-1}
        >
          <Icon icon="heroicons:x-mark" />
        </button>
      {:else}
        <span class="form-autocomplete__chevron" aria-hidden="true">
          <Icon icon="heroicons:chevron-down" />
        </span>
      {/if}
    </div>
  </div>

  <!-- Dropdown popover (uses Popover API to render in top layer, bypassing stacking contexts) -->
  <!-- role="presentation" container; onmousedown prevents focus loss from input -->
  <div
    bind:this={popoverElement}
    id={listboxId}
    class="form-autocomplete__popover"
    popover="manual"
    role="presentation"
    style={popoverStyle}
    onmousedown={(e) => e.preventDefault()}
  >
    <ul class="form-autocomplete__listbox" role="listbox" aria-label={t.suggestions}>
      {#if isLoading}
        <li class="form-autocomplete__status form-autocomplete__status--loading">
          <Icon icon="heroicons:arrow-path" class="form-autocomplete__status-icon" />
          <span>{t.loadingPending}</span>
        </li>
      {:else if error}
        <li class="form-autocomplete__status form-autocomplete__status--error">
          <Icon icon="heroicons:exclamation-triangle" class="form-autocomplete__status-icon" />
          <span>{error}</span>
          <button type="button" class="form-autocomplete__retry" onclick={handleRetry}>
            {t.retry}
          </button>
        </li>
      {:else if suggestions.length === 0}
        <li class="form-autocomplete__status form-autocomplete__status--empty">
          <Icon icon="heroicons:magnifying-glass" class="form-autocomplete__status-icon" />
          <span>{t.noResults}</span>
        </li>
      {:else}
        {#each suggestions as option, index (option.value)}
          <!-- WAI-ARIA combobox: keyboard nav handled on input, not individual options -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <li
            id={getOptionId(index)}
            class="form-autocomplete__option"
            class:form-autocomplete__option--highlighted={index === highlightedIndex}
            class:form-autocomplete__option--selected={isSelected(option.value)}
            role="option"
            aria-selected={isSelected(option.value)}
            onmouseenter={() => (highlightedIndex = index)}
            onclick={() => selectOption(option)}
          >
            <span class="form-autocomplete__option-label">{option.label}</span>
            {#if isSelected(option.value)}
              <Icon icon="heroicons:check" class="form-autocomplete__option-check" />
            {/if}
          </li>
        {/each}
      {/if}
    </ul>
  </div>
</div>

<style>
  .form-autocomplete {
    position: relative;
    width: 100%;
  }

  .form-autocomplete--disabled {
    pointer-events: none;
  }

  /* Field container styled like a textfield */
  .form-autocomplete__field {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--fd-space-3xs);
    min-height: 2.625rem;
    padding: var(--fd-space-3xs) 2.5rem var(--fd-space-3xs) var(--fd-space-md);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-control-radius);
    font-size: var(--fd-text-sm);
    font-family: inherit;
    color: var(--fd-foreground);
    background-color: var(--fd-background);
    transition: all var(--fd-transition-normal);
    box-shadow: var(--fd-shadow-sm);
    cursor: text;
    position: relative;
  }

  .form-autocomplete__field:hover {
    border-color: var(--fd-border-strong);
    background-color: var(--fd-background);
  }

  .form-autocomplete__field--focused {
    border-color: var(--fd-ring);
    background-color: var(--fd-background);
  }

  .form-autocomplete--disabled .form-autocomplete__field {
    background-color: var(--fd-muted);
    border-color: var(--fd-border-muted);
    color: var(--fd-muted-foreground);
    cursor: not-allowed;
    opacity: 1;
  }

  /* Multiple mode - textarea-like styling */
  .form-autocomplete--multiple .form-autocomplete__field {
    min-height: 3rem;
    align-content: flex-start;
  }

  /* Tags container */
  .form-autocomplete__tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--fd-space-3xs);
    align-items: center;
  }

  /* Individual tag - selected item chip */
  .form-autocomplete__tag {
    display: inline-flex;
    align-items: center;
    gap: var(--fd-space-3xs);
    padding: var(--fd-space-3xs) var(--fd-space-3xs) var(--fd-space-3xs) var(--fd-space-xs);
    background-color: var(--fd-primary-muted);
    border: 1px solid var(--fd-primary-muted);
    border-radius: var(--fd-radius-md);
    font-size: 0.8125rem;
    color: var(--fd-primary-hover);
    line-height: 1.2;
    max-width: 100%;
  }

  .form-autocomplete__tag-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 12rem;
  }

  .form-autocomplete__tag-remove {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.125rem;
    margin-left: 0.125rem;
    border: none;
    border-radius: var(--fd-radius-sm);
    background: transparent;
    color: var(--fd-primary);
    cursor: pointer;
    transition: all var(--fd-transition-fast);
    flex-shrink: 0;
  }

  .form-autocomplete__tag-remove:hover {
    background-color: var(--fd-primary-muted);
    color: var(--fd-primary-hover);
  }

  .form-autocomplete__tag-remove :global(svg) {
    width: 0.875rem;
    height: 0.875rem;
  }

  /* Input area */
  .form-autocomplete__input-area {
    flex: 1;
    min-width: 4rem;
    display: flex;
    align-items: center;
  }

  .form-autocomplete__input {
    width: 100%;
    padding: var(--fd-space-3xs) 0;
    border: none;
    outline: none;
    font-size: var(--fd-text-sm);
    font-family: inherit;
    color: var(--fd-foreground);
    background-color: transparent;
  }

  .form-autocomplete__input::placeholder {
    color: var(--fd-muted-foreground);
  }

  /* Status icons */
  .form-autocomplete__icons {
    position: absolute;
    right: var(--fd-space-xs);
    top: 0.625rem;
    display: flex;
    align-items: center;
    gap: var(--fd-space-3xs);
  }

  .form-autocomplete__chevron,
  .form-autocomplete__spinner {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--fd-muted-foreground);
    pointer-events: none;
  }

  .form-autocomplete__chevron :global(svg),
  .form-autocomplete__spinner :global(svg) {
    width: 1rem;
    height: 1rem;
  }

  .form-autocomplete__spinner {
    animation: autocomplete-spin 1s linear infinite;
  }

  @keyframes autocomplete-spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(360deg);
    }
  }

  .form-autocomplete__clear {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--fd-space-3xs);
    border: none;
    border-radius: var(--fd-radius-sm);
    background: transparent;
    color: var(--fd-muted-foreground);
    cursor: pointer;
    transition: all var(--fd-transition-fast);
  }

  .form-autocomplete__clear:hover {
    background-color: var(--fd-muted);
    color: var(--fd-foreground);
  }

  .form-autocomplete__clear :global(svg) {
    width: 1rem;
    height: 1rem;
  }

  /* Popover container - renders in top layer via Popover API */
  .form-autocomplete__popover {
    position: fixed;
    /* UA [popover] sets inset: 0; without this reset the inline `bottom`
       of the flip-above placement loses to top: 0 and the list sticks to
       the top of the viewport. */
    inset: auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    overflow: visible;
  }

  /* Reset default popover styles */
  .form-autocomplete__popover:popover-open {
    display: block;
  }

  /* Dropdown listbox inside popover */
  .form-autocomplete__listbox {
    margin: 0;
    padding: var(--fd-space-3xs);
    list-style: none;
    background-color: var(--fd-background);
    border: 1px solid var(--fd-border);
    border-radius: var(--fd-control-radius);
    box-shadow: var(--fd-shadow-lg);
    overflow-y: auto;
    max-height: inherit;
  }

  .form-autocomplete__option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--fd-space-xs) var(--fd-space-md);
    border-radius: var(--fd-radius-md);
    cursor: pointer;
    transition: background-color var(--fd-transition-fast);
  }

  .form-autocomplete__option:hover,
  .form-autocomplete__option--highlighted {
    background-color: var(--fd-muted);
  }

  .form-autocomplete__option--selected {
    background-color: var(--fd-primary-muted);
  }

  .form-autocomplete__option--highlighted.form-autocomplete__option--selected {
    background-color: var(--fd-primary-muted);
  }

  .form-autocomplete__option-label {
    font-size: var(--fd-text-sm);
    color: var(--fd-foreground);
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .form-autocomplete__option :global(.form-autocomplete__option-check) {
    width: 1rem;
    height: 1rem;
    color: var(--fd-primary);
    flex-shrink: 0;
    margin-left: var(--fd-space-xs);
  }

  /* Status messages */
  .form-autocomplete__status {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-md);
    font-size: var(--fd-text-sm);
    color: var(--fd-muted-foreground);
  }

  .form-autocomplete__status--loading {
    color: var(--fd-primary);
  }

  .form-autocomplete__status--error {
    color: var(--fd-error);
    flex-wrap: wrap;
  }

  .form-autocomplete__status--empty {
    color: var(--fd-muted-foreground);
  }

  .form-autocomplete__status :global(.form-autocomplete__status-icon) {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  .form-autocomplete__status--loading :global(.form-autocomplete__status-icon) {
    animation: autocomplete-spin 1s linear infinite;
  }

  .form-autocomplete__retry {
    margin-left: auto;
    padding: var(--fd-space-3xs) var(--fd-space-xs);
    border: 1px solid var(--fd-error);
    border-radius: var(--fd-radius-sm);
    background-color: transparent;
    color: var(--fd-error);
    font-size: var(--fd-text-xs);
    font-weight: 500;
    cursor: pointer;
    transition: all var(--fd-transition-fast);
  }

  .form-autocomplete__retry:hover {
    background-color: var(--fd-error-muted);
  }
</style>
