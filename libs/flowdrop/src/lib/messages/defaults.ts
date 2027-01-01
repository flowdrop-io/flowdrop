/**
 * Default English strings for every user-facing label, message, and tooltip
 * rendered by FlowDrop.
 *
 * Consumers override any subset by passing `messages={() => partial}` to the
 * root `<FlowDrop>` component (see `./context.ts`).
 *
 * Conventions:
 *   - Group by **domain** (form, interrupt, chat, navigation, status, nodes,
 *     common), not by component file path. Component paths churn; domains
 *     don't.
 *   - Parameterised strings are **functions**, not template strings with
 *     placeholders. The compiler then enforces the param shape at every call
 *     site.
 *   - Leaves are either `string` or `(params) => string`. Nothing else.
 *
 * The nouns for what is on the canvas (step, wire) come from `terms`; a text
 * never spells them out, or a host's own word would not reach it. "Step" in
 * another sense (a step of a turn's tool calls, "bigger steps") stays spelled out.
 */

import { a, capitalized, defaultTerms, englishCounted, wordsOf, type Terms } from './terms.js';

/** The English texts, with the things on the canvas called by `terms`. */
export function buildMessages(terms: Terms) {
  return messagesFrom(terms, wordsOf(terms));
}

const messagesFrom = (
  terms: Terms,
  { step, steps, Step, Steps, wire, wires, Wire, Wires }: ReturnType<typeof wordsOf>
) => ({
  // What the things on the canvas are called. Replacing one here changes every
  // English text that names it; a text the host replaces itself stays as it wrote it.
  terms,

  // How many of what: "2 steps and 1 note".
  counted: englishCounted,

  common: {
    save: 'Save',
    cancel: 'Cancel',
    confirm: 'Confirm',
    close: 'Close',
    delete: 'Delete',
    yes: 'Yes',
    no: 'No'
  },

  form: {
    // The Ports tab: Show/Hide per port.
    ports: {
      hide: ({ port }: { port: string }) => `Hide port ${port}`,
      show: ({ port }: { port: string }) => `Show port ${port}`,
      shown: 'Shown on the canvas',
      hidden: 'Hidden from the canvas',
      locked: ({ port }: { port: string }) => `${port} is always shown`,
      lockedHint: `Always shown. The ${step} type decides this port.`,
      wired: ({ port }: { port: string }) => `${port} is connected and can't be hidden`,
      wiredHint: ({ n }: { n: number }) =>
        n === 1
          ? `Connected (1). Remove its ${wire} on the canvas to hide it.`
          : `Connected (${n}). Remove its ${wires} on the canvas to hide it.`,
      published: ({ port }: { port: string }) =>
        `${port} is on the workflow interface and can't be hidden`,
      publishedHint: 'On the workflow interface. Remove it from the interface to hide it.',
      // For a host that does not offer the interface, so there is nowhere to remove it.
      publishedHintNoInterface: 'On the workflow interface, so it cannot be hidden.'
    },
    array: {
      // Item-level controls — `n` is the 1-based item position the user sees.
      itemLabel: ({ n }: { n: number }) => `Item ${n}`,
      expandItem: 'Expand item',
      collapseItem: 'Collapse item',
      moveItemUp: ({ n }: { n: number }) => `Move item ${n} up`,
      moveItemDown: ({ n }: { n: number }) => `Move item ${n} down`,
      deleteItem: ({ n }: { n: number }) => `Delete item ${n}`,
      moveUp: 'Move up',
      moveDown: 'Move down',
      // Live announcement after an Alt+Arrow reorder (array rows and interface ports).
      movedTo: ({ name, n, total }: { name: string; n: number; total: number }) =>
        `${name} moved to position ${n} of ${total}`,
      delete: 'Delete item',
      rowActions: ({ n }: { n: number }) => `Actions for item ${n}`,
      // An array a sibling field names an item of (`x-item-ref`), e.g. a default branch.
      makeDefault: 'Make default',
      defaultBadge: 'default',
      noDefault: `No default: the ${step} fails when nothing matches`,
      defaultFromInput: 'Default: set by input',
      defaultDangling: ({ name }: { name: string }) =>
        `The default "${name}" matches no item. Make one of the items the default.`,
      // Boolean rendering inside array items.
      yes: 'Yes',
      no: 'No',
      // Empty state and limits.
      empty: 'No items yet',
      add: 'Add Item',
      count: ({ n }: { n: number }) => `${n} item${n !== 1 ? 's' : ''}`,
      min: ({ n }: { n: number }) => `Min: ${n}`,
      max: ({ n }: { n: number }) => `Max: ${n}`,
      unsupported: ({ type }: { type: string }) =>
        `Complex item type "${type}" is not fully supported.`
    },

    markdown: {
      placeholder: 'Write your markdown here...',
      // Toolbar action labels (rendered as `title` and used in `title` with
      // an optional shortcut suffix appended by the component).
      bold: 'Bold',
      italic: 'Italic',
      strikethrough: 'Strikethrough',
      heading1: 'Heading 1',
      heading2: 'Heading 2',
      heading3: 'Heading 3',
      quote: 'Quote',
      unorderedList: 'Unordered List',
      orderedList: 'Ordered List',
      link: 'Link',
      image: 'Image',
      table: 'Table',
      // Region/widget aria-labels.
      editor: 'Markdown editor',
      toolbar: 'Markdown formatting',
      // Status bar metric labels (the metric value is appended after the colon).
      words: 'words',
      lines: 'lines',
      characters: 'characters'
    },

    autocomplete: {
      removeTag: ({ label }: { label: string }) => `Remove ${label}`,
      loading: 'Loading suggestions',
      loadingPending: 'Loading suggestions...',
      clearAll: 'Clear all selections',
      suggestions: 'Suggestions',
      retry: 'Retry',
      timedOut: 'The request timed out',
      invalidUrl: 'Suggestions are not available: the field has an invalid URL',
      noResults: 'No results found'
    },

    field: {
      required: 'required',
      // A field whose type or enum admits null: the toggle that stores null for it.
      nullToggle: 'null',
      nullToggleLabel: ({ label }: { label: string }) => `Set ${label} to null`,
      nullToggleTitle: 'Store null instead of a value. Turn off to bring the value back.',
      nullValue: 'null',
      // A field whose only value is null, while nothing is stored: the key is absent, not null.
      notSet: 'Not set',
      // The empty option of a select whose schema has a default; the value is that default's label.
      defaultOption: ({ value }: { value: string }) => `Default (${value})`,
      // The hint of any field marked when_missing: skip, whether or not a value is stored.
      skippedWhenNotSet: 'Skipped when not set'
    },

    toggle: {
      enabled: 'Enabled',
      disabled: 'Disabled'
    },

    schema: {
      save: 'Save',
      cancel: 'Cancel',
      empty: 'No schema properties defined.'
    },

    code: {
      // FormCodeEditor — JSON editor aria-label.
      editor: 'JSON editor'
    },

    template: {
      // FormTemplateEditor — Mustache/template editor aria-label.
      editor: 'Template editor'
    }
  },

  interrupt: {
    // Shared resolution notice rendered after any interrupt prompt is answered.
    responseSubmitted: 'Response submitted',
    responseSubmittedBy: ({ name }: { name: string }) => `Response submitted by ${name}`,

    confirmation: {
      yes: 'Yes',
      no: 'No'
    },

    choice: {
      submit: 'Submit',
      // Selection counter rendered inside the picker, e.g. "2 of 5 selected".
      selectedCount: ({ n, total }: { n: number; total: number }) => `${n} of ${total} selected`,
      min: ({ n }: { n: number }) => `(min: ${n})`,
      max: ({ n }: { n: number }) => `(max: ${n})`
    },

    review: {
      acceptAll: 'Accept All',
      rejectAll: 'Reject All',
      submit: 'Submit Review',
      empty: '(empty)',
      yes: 'Yes',
      no: 'No',
      // Per-row controls.
      acceptItem: ({ label }: { label: string }) => `Accept ${label}`,
      rejectItem: ({ label }: { label: string }) => `Reject ${label}`,
      accept: 'Accept',
      reject: 'Reject',
      accepted: 'Accepted',
      rejected: 'Rejected',
      // Diff/preview controls.
      rendered: 'Rendered',
      rawHtml: 'Raw HTML',
      original: 'Original:',
      proposed: 'Proposed:',
      diff: 'Diff:',
      // Header counter — accepted decisions out of total.
      counter: ({ accepted, total }: { accepted: number; total: number }) =>
        `${accepted} of ${total} accepted`,
      // Footer summary — accepted/rejected breakdown.
      summary: ({
        accepted,
        rejected,
        total
      }: {
        accepted: number;
        rejected: number;
        total: number;
      }) => `${accepted} accepted, ${rejected} rejected out of ${total} changes`
    },

    form: {
      submit: 'Submit',
      // Boolean and empty-cell rendering in the submitted-values readout.
      yes: 'Yes',
      no: 'No',
      empty: '—',
      submittedValuesTitle: 'Submitted Values'
    },

    text: {
      placeholder: 'Enter your response...',
      min: ({ n }: { n: number }) => `(min: ${n})`,
      submit: 'Submit'
    },

    bubble: {
      // Pre-resolution status — keyed by interrupt kind.
      required: {
        confirmation: 'Confirmation Required',
        selection: 'Selection Required',
        input: 'Input Required',
        form: 'Form Required',
        review: 'Review Required',
        default: 'Action Required'
      },
      // Post-resolution status.
      submitted: {
        confirmation: 'Confirmation Submitted',
        selection: 'Selection Made',
        input: 'Input Submitted',
        form: 'Form Submitted',
        review: 'Review Submitted',
        default: 'Response Submitted'
      },
      cancelled: 'Cancelled',
      // The one line an answered prompt folds to.
      resolved: {
        confirmed: ({ value }: { value: string }) => `Confirmed · ${value}`,
        declined: ({ value }: { value: string }) => `Declined · ${value}`,
        chose: ({ value }: { value: string }) => `Chose · ${value}`,
        submitted: 'Submitted',
        submittedValue: ({ value }: { value: string }) => `Submitted · ${value}`,
        by: ({ name }: { name: string }) => `by ${name}`
      },
      errorRetry: 'Error - Click to Retry',
      retry: 'Retry',
      cancel: 'Cancel',
      fromWorkflow: `From workflow ${step}`,
      nodeIdTooltip: ({ id }: { id: string }) => `Node ID: ${id}`
    }
  },

  navigation: {
    // Product name: the navbar logo's accessible name and title, the fallback alt
    // text of a branded logo, and the page <title>.
    appName: 'FlowDrop',
    tagline: 'Visual Workflow Manager',
    breadcrumbAriaLabel: 'Breadcrumb',
    connected: 'Connected',
    unsavedChanges: 'Unsaved changes',
    settingsTitle: 'Settings',
    settingsAriaLabel: 'Open settings',
    // The gear menu: an Appearance switch, then the full settings dialog.
    appearance: {
      label: 'Appearance',
      light: 'Light',
      dark: 'Dark',
      // Follow the operating system (no host colour scheme given).
      system: 'System',
      // Hint under the switch when the host's scheme is offered: its name comes
      // from the host (`colorScheme.host.label`), `scheme` is Light or Dark.
      hostHint: ({ label, scheme }: { label: string; scheme: string }) =>
        `${label} · currently ${scheme}`,
      systemHint: ({ scheme }: { scheme: string }) => `Following your system · currently ${scheme}`,
      allSettings: 'All settings…'
    },
    // Default primary action labels rendered when no `navbarActions` prop is supplied.
    save: 'Save',
    export: 'Export',
    import: 'Import',
    workflowSettings: 'Workflow Settings',
    // The ghost button in the navbar that opens the workflow-settings panel.
    workflowButton: 'Workflow',
    workflowButtonTitle: 'Workflow settings',
    // Accessible name of the chevron that opens the Save menu.
    moreActions: 'More actions',
    // Right-sidebar workflow settings panel (distinct from the navbar action label above).
    workflowSettingsPanelTitle: 'Workflow Settings',
    workflowSettingsPanelSubtitle: 'Settings',
    workflowSettingsGeneralTab: 'General',
    workflowSettingsInterfaceTab: 'Interface',
    workflowSettingsPlaygroundTab: 'Playground',
    // The one muted line under the tabs: "6 steps · 6 wires".
    // `nodes` counts what can run: a note is not a step.
    workflowCounts: ({ nodes, connections }: { nodes: number; connections: number }) =>
      `${nodes} ${nodes === 1 ? step : steps} · ${connections} ${connections === 1 ? wire : wires}`,
    nodeConfigDescription: 'Node configuration',
    closeSettings: 'Close settings',
    closeConfigModal: 'Close configuration modal',
    copyId: 'Copy ID to clipboard',
    // Bottom panel tab labels.
    bottomPanel: {
      console: 'Console',
      chat: 'AI Assistant'
    },
    // The Edit | Test switch in the canvas toolbar.
    editorMode: {
      label: 'Editor mode',
      edit: 'Edit',
      test: 'Test',
      // Tooltips: the shortcut toggles the mode.
      editTitle: 'Edit the workflow (T)',
      testTitle: 'Test the workflow (T)',
      // Why Edit is disabled where only testing is allowed (`testWhenLocked`).
      editUnavailable: 'You can test this workflow but not change it',
      // Accessible name of the canvas toolbar that holds the switch.
      toolbarLabel: 'Canvas',
      // Title of the dot on Test while a run is going or waiting. Unused since
      // the run pill replaced the dot; kept so existing overrides still type-check.
      runActive: 'A test run is going or waiting'
    }
  },

  // The step count (and cycle warning) beside the canvas zoom controls. Notes are not counted.
  canvasStatus: {
    nodeCount: ({ n }: { n: number }) => `${n} ${n === 1 ? step : steps}`,
    // Title / accessible name of the count: the full tally.
    summary: ({ nodes, edges }: { nodes: number; edges: number }) =>
      `${nodes} ${nodes === 1 ? step : steps} · ${edges} ${edges === 1 ? wire : wires}`,
    cycles: 'Cycles detected',
    cyclesTitle: 'The workflow contains a cycle'
  },

  // The drawn bus on the canvas.
  bus: {
    name: (p: { name: string }) => `Bus ${p.name}`,
    unnamed: 'Bus',
    lines: (p: { count: number }) => (p.count === 1 ? '1 line' : `${p.count} lines`),
    // The switch beside the zoom buttons.
    showWires: `Show plain ${wires}`,
    showBuses: 'Show buses',
    // Hints near the pointer while drawing a bus, and the toast for a bus too short to keep.
    drawStart: 'Press and drag to draw the bus',
    drawRelease: 'Let go to finish',
    drawNext: 'Click the next corner',
    drawFinish: 'Click here to finish',
    tooShort: 'That was too short',
    tooShortBody: 'Make it a little longer.',
    // The toast when the saved buses are of a kind this editor does not know.
    unreadable: 'Buses cannot be changed',
    unreadableBody: 'What is stored in metadata.buses cannot be read, so it is left as it is.',
    // Editing a bus: its menu, the name field and the points where wires meet it.
    rename: 'Rename',
    unpinAll: `Unpin all ${wires}`,
    delete: 'Delete bus',
    nameLabel: 'Bus name',
    nameEmpty: 'A bus needs a name',
    confirmDelete: (p: { name: string }) => `Delete the bus “${p.name}”? Its ${wires} stay.`,
    endTip: 'Drag to make the bus longer or shorter',
    pinTip: `Drag to pin this ${wire} in place`,
    pinnedTip: 'Pinned here. Double-click to unpin.',
    // Connecting: what is said when something is dropped on a bus.
    lineOn: (p: { line: string }) => `${p.line} is on the bus`,
    lineOnBody: `No ${wire} is saved until something takes it.`,
    lineAlready: (p: { line: string }) => `${p.line} is already on the bus`,
    dataOnly: 'Only data can go on a bus',
    dataOnlyBody: 'Connect trigger and tool outputs from port to port.',
    eventInput: 'This input only takes a trigger',
    portUnknown: 'Its port is not known',
    // The list an input dropped on a bus opens.
    takeTitle: (p: { port: string }) => `Take which line for ${p.port}?`,
    noLines: 'No lines yet.',
    noLinesHint: 'Drop an output on the bus first.',
    from: (p: { node: string }) => `from ${p.node}`,
    wouldLoop: (p: { node: string }) => `Would loop: ${p.node} depends on this ${step}`,
    takenHere: 'Already taken here',
    // The lines of a bus, in its menu and on a plugged node.
    linesHeading: 'Lines',
    takenBy: (p: { nodes: string }) => `to ${p.nodes}`,
    nobody: 'nobody yet',
    remove: 'Remove',
    removeFromBus: 'Remove from bus',
    removeWire: `Remove ${wire}`,
    takeOff: 'Take off the bus',
    wiresStay: (p: { count: number; why: string }) =>
      `${p.count} ${p.count === 1 ? 'stays' : 'stay'}: ${p.why.charAt(0).toLowerCase()}${p.why.slice(1)}`,
    unpin: 'Unpin',
    confirmRemoveWire: (p: { line: string; node: string }) =>
      `Delete the ${wire} that brings ${p.line} to ${p.node}?`,
    // Plugging a bus into a node.
    plugLabel: (p: { node: string }) => `Plug the bus into ${p.node}`,
    plugTip: 'Drag to the bus to plug it in',
    pluggedIn: (p: { count: number }) =>
      p.count === 1 ? 'Plugged in 1 line' : `Plugged in ${p.count} lines`,
    nothingToPlug: 'Nothing to plug in',
    allLoop: 'Every line on the bus would loop.',
    allTaken: `Every line has its own ${wire} to this ${step} already.`,
    leftOut: (p: { lines: string }) => `Left out, would loop: ${p.lines}.`,
    configSet: (p: { label: string; value: string }) => `${p.label} set to ${p.value}.`,
    listTitle: (p: { node: string }) => `Lines for ${p.node}`,
    listLabel: (p: { node: string; count: number; spare: number }) =>
      `${p.node} takes ${p.count === 1 ? '1 line' : `${p.count} lines`}${p.spare ? `, ${p.spare} more on the bus` : ''}`,
    add: 'Add',
    leaveOut: 'Take off',
    unplug: 'Unplug',
    // The port menu and the node menu. `name` is given when there is more than one bus.
    putOnBus: (p: { name?: string }) => (p.name ? `Put on bus ${p.name}` : 'Put on bus'),
    takeFromBus: (p: { name?: string }) =>
      p.name ? `Take a line from bus ${p.name}` : 'Take a line from bus',
    plugInto: (p: { name?: string }) => (p.name ? `Plug into bus ${p.name}` : 'Plug into bus'),
    linesFromBus: (p: { name?: string }) =>
      p.name ? `Lines from bus ${p.name}` : 'Lines from bus',
    alreadyOn: 'Already on the bus',
    whichBus: (p: { node: string }) => `Plug which bus into ${p.node}?`,
    // The wires of a bus, from its menu.
    wires: Wires,
    wiresTitle: (p: { name: string }) => `${Wires} on ${p.name}`,
    wireTo: (p: { line: string; node: string; port: string }) => `${p.line} → ${p.node}.${p.port}`,
    wireFrom: (p: { line: string; node: string }) => `${p.line} from ${p.node}`,
    cableTo: (p: { node: string }) => `Cable to ${p.node}`,
    pin: 'Pin here',
    // What a screen reader hears on a bus.
    describe: (p: { lines: string }) => `Lines: ${p.lines}`,
    describeEmpty: 'No lines yet.',
    describeLine: (p: { line: string; from: string; to: string }) =>
      p.to
        ? `${p.line}: from ${p.from} to ${p.to}.`
        : `${p.line}: from ${p.from}, taken by nobody.`,
    describePort: (p: { node: string; port: string }) => `${p.node} ${p.port}`,
    describeKeys: 'Press Enter for the bus menu.',
    // Drawing from the keyboard.
    penLabel: 'Draw a bus',
    penKeys: 'Arrows move. Enter or Space places the start. Esc cancels.',
    penDrawing: 'Arrows draw and turn. Shift takes bigger steps. Enter finishes. Esc cancels.',
    // Reshaping from the keyboard.
    reshape: 'Reshape',
    reshapeKeys: 'Arrows move. Tab picks the next part. Enter keeps, Esc puts back.',
    partFirstEnd: 'First end',
    partLastEnd: 'Last end',
    partPiece: (p: { n: number; count: number }) => `Piece ${p.n} of ${p.count}`,
    partWire: (p: { wire: string }) => `${Wire} point: ${p.wire}`,
    // Said once, to a screen reader, after something happened.
    saidAdded: 'Bus added.',
    // An arrow while drawing or reshaping: how far in px (one of dx, dy) and the bus's length.
    saidStep: (p: { dx: number; dy: number; length?: number }) => {
      const way = p.dx < 0 ? 'Left' : p.dx > 0 ? 'Right' : p.dy < 0 ? 'Up' : 'Down';
      const moved = `${way} ${Math.abs(p.dx + p.dy)}.`;
      return p.length ? `${moved} Bus ${p.length} long.` : moved;
    },
    saidNoStep: 'Cannot go further.',
    saidDropped: 'Drawing dropped.',
    saidChanged: 'Bus changed.',
    saidPutBack: 'Bus put back.',
    saidRenamed: (p: { name: string }) => `Bus renamed to ${p.name}.`,
    saidDeleted: `Bus deleted. Its ${wires} stay.`,
    saidTaken: (p: { node: string; line: string }) => `${p.node} takes ${p.line}.`,
    saidLeftOut: (p: { node: string; line: string }) =>
      `${p.line} to ${p.node} is off the bus. Its ${wire} stays.`,
    saidUnplugged: (p: { node: string }) => `${p.node} unplugged. Its ${wires} stay.`,
    saidLineRemoved: (p: { line: string }) => `${p.line} taken off the bus.`,
    saidWireRemoved: `${Wire} removed.`,
    saidPutOn: (p: { count: number }) =>
      p.count === 1 ? `${Wire} put on the bus.` : `${p.count} ${wires} put on the bus.`,
    saidTakenOff: (p: { count: number }) =>
      p.count === 1 ? `${Wire} taken off the bus.` : `${p.count} ${wires} taken off the bus.`,
    saidPinned: `${Wire} pinned.`,
    saidUnpinned: 'Unpinned.'
  },

  // Lanes drawn on the canvas.
  swimlanes: {
    unnamed: 'Lanes',
    unnamedLane: 'Lane',
    // `what` is what the lane holds, counted by kind ("2 steps and 1 note"); `count` is all of it.
    lane: (p: { name: string; count: number; what?: string }) =>
      `${p.name}, ${p.what ?? `${p.count} ${p.count === 1 ? step : steps}`}`,
    // The label at the pointer while cards are dragged.
    into: (p: { name: string }) => `Into ${p.name}`,
    out: 'Out of the lanes',
    // The menu of a step, or of several.
    moveTo: 'Move to lane',
    inSet: (p: { set: string; lane: string }) => `${p.lane} (${p.set})`,
    takeOut: 'Take out of the lanes',
    // Said once, to a screen reader, after something happened.
    saidInto: (p: { name: string }) => `Moved to ${p.name}.`,
    saidOut: 'Out of the lanes.',
    // Drawing lanes with the toolbox, by pointer or keys.
    penLabel: 'Draw lanes',
    penStart: `Drag around the ${steps}, or click two corners`,
    penRelease: 'Let go to finish',
    penSecond: 'Click the other corner',
    penKeys: 'Arrows move. Enter or Space places a corner. Esc cancels.',
    penSizing: 'Arrows size it. Shift takes bigger steps. Enter finishes. Esc cancels.',
    saidSize: (p: { width: number; height: number; count: number; what?: string }) =>
      `${p.width} by ${p.height}, ${p.what ?? `${p.count} ${p.count === 1 ? step : steps}`}.`,
    saidCursor: (p: { x: number; y: number }) => `At ${p.x}, ${p.y}.`,
    overlap: 'Lanes cannot overlap',
    overlapBody: 'Keep clear of the lanes that are there.',
    tooSmall: 'That was too small',
    tooSmallBody: `Drag a box around the ${steps} you want.`,
    saidAdded: 'Lanes added.',
    saidDropped: 'Drawing dropped.',
    // The parts of the lanes, their menus and what is said after a change.
    setLabel: (p: { name: string }) => `${p.name}, lanes`,
    setKeys: 'Arrows move the lanes. Enter opens the menu. F2 renames.',
    laneKeys:
      'Shift and arrows change the size. Alt and up or down moves the lane. Enter opens the menu. F2 renames.',
    nameLabel: 'Lane name',
    setNameLabel: 'Name of the lanes',
    nameEmpty: 'A name is needed',
    rename: 'Rename',
    addButton: 'Lane',
    addLane: 'Add lane',
    tidyLane: 'Tidy this lane',
    tidyLanes: 'Tidy these lanes',
    addAbove: 'Add lane above',
    addBelow: 'Add lane below',
    moveUp: 'Move up',
    moveDown: 'Move down',
    taller: 'Taller',
    longer: 'Longer',
    shorter: 'Shorter',
    removeLane: 'Remove lane',
    removeAll: 'Remove all lanes',
    removeSet: 'Remove lanes',
    stepsStay: `The ${steps} stay`,
    confirmRemoveLane: (p: { name: string }) => `Remove the lane “${p.name}”? The ${steps} stay.`,
    confirmRemoveSet: (p: { name: string }) => `Remove the lanes “${p.name}”? The ${steps} stay.`,
    saidRenamed: (p: { name: string }) => `Renamed to ${p.name}.`,
    saidLaneAdded: 'Lane added.',
    saidLaneRemoved: `Lane removed. The ${steps} stay.`,
    saidRemoved: `Lanes removed. The ${steps} stay.`,
    saidOrder: (p: { name: string; n: number; count: number }) =>
      `${p.name} is now lane ${p.n} of ${p.count}.`,
    saidHeight: (p: { name: string; size: number }) => `${p.name} is ${p.size} high.`,
    saidLength: (p: { length: number }) => `The lanes are ${p.length} long.`,
    saidMoved: 'Lanes moved.',
    saidNoStep: 'Cannot go further.'
  },

  // The toolbox on the left edge of the canvas. The names are also the tooltips.
  toolbox: {
    label: 'Tools',
    move: 'Move view',
    select: 'Select area',
    bus: 'Bus',
    lanes: 'Lanes',
    more: 'More'
  },

  // "Tidy up": the layout sweep from the canvas button, the canvas menu and the node menu.
  tidy: {
    // The canvas button's accessible name, tooltip and the canvas menu entry.
    button: 'Tidy up',
    // The button beside it (`layout auto`): its accessible name, its tooltip and the toast afterwards.
    auto: 'Auto layout',
    autoTitle: `Auto layout: place every ${step} and bus anew`,
    autoDone: 'Laid out anew',
    // Toast after a tidy that changed something. The body lists what improved, joined with " · ".
    done: 'Tidied up',
    straightened: ({ n }: { n: number }) => `${n} ${n === 1 ? wire : wires} straightened`,
    uncrossed: ({ n }: { n: number }) => `${n} crossing${n !== 1 ? 's' : ''} removed`,
    unbackward: ({ n }: { n: number }) =>
      `${n} ${n === 1 ? wire : wires} turned to flow left to right`,
    // `left` is what is still overlapping or too close afterwards (0 or absent: nothing).
    unoverlapped: ({ n, left }: { n: number; left?: number }) =>
      `${n} overlap${n !== 1 ? 's' : ''} fixed${left ? `, ${left} left` : ''}`,
    spaced: ({ n, left }: { n: number; left?: number }) =>
      `${n} pair${n !== 1 ? 's' : ''} of cards spaced out${left ? `, ${left} still too close` : ''}`,
    // When something got worse: what it cost, one phrase each, joined with ", " into `tradeOff`.
    moreOverlaps: ({ n }: { n: number }) => `${n} more overlap${n !== 1 ? 's' : ''}`,
    moreSpacing: ({ n }: { n: number }) => `${n} more pair${n !== 1 ? 's' : ''} too close`,
    morePassed: ({ n }: { n: number }) => `${n} more ${n === 1 ? wire : wires} through a port`,
    fewerStraight: ({ n }: { n: number }) => `${n} fewer straight ${n === 1 ? wire : wires}`,
    moreBackward: ({ n }: { n: number }) =>
      `${n} more ${n === 1 ? wire : wires} running right to left`,
    moreCrossings: ({ n }: { n: number }) => `${n} more crossing${n !== 1 ? 's' : ''}`,
    tradeOff: ({ what }: { what: string }) => `but ${what}`,
    // Toast title when Tidy up refuses the graph (too many steps).
    tooLarge: `Too many ${steps} to tidy at once`,
    unpassed: ({ n }: { n: number }) =>
      `${n} ${n === 1 ? wire : wires} no longer run${n !== 1 ? '' : 's'} through a port`,
    undo: 'Undo',
    // One more phrase when drawn lanes changed size.
    lanesResized: 'lanes resized',
    // Toast when nothing would improve: nothing moved.
    alreadyTidy: 'Layout is already tidy',
    alreadyTidyBody: 'Nothing would improve, so nothing moved.',
    nodeAlreadyTidy: `${Step} is already tidy`,
    // The same for a note, a caption or an item; `kind` is its term.
    otherAlreadyTidy: ({ kind }: { kind: string }) => `${capitalized(kind)} is already tidy`,
    nodesAlreadyTidy: 'Everything here is already tidy'
  },

  contextMenu: {
    // aria-label of the canvas context menu.
    menuLabel: 'Canvas actions',
    configure: 'Configure',
    delete: 'Delete',
    // `what` is the selection counted by kind ("2 steps and 1 note"); `n` is all of it.
    deleteNodes: ({ n, what }: { n: number; what?: string }) =>
      `Delete ${what ?? `${n} ${n === 1 ? step : steps}`}`,
    addCaption: 'Add caption',
    editText: 'Edit text',
    duplicate: 'Duplicate',
    swap: `Swap ${step}`,
    // Tidies the node(s): column, port order, straight wires, free space (`layout node beautify`).
    tidyNode: `Tidy ${step}`,
    // Swap and Tidy on a note, a caption or an item; `kind` is its term.
    swapOther: ({ kind }: { kind: string }) => `Swap ${kind}`,
    tidyOther: ({ kind }: { kind: string }) => `Tidy ${kind}`,
    tidyNodes: ({ n, what }: { n: number; what?: string }) =>
      `Tidy ${what ?? `${n} ${n === 1 ? step : steps}`}`,
    // The pane menu's "Tidy up" (the whole graph).
    tidyLayout: 'Tidy up',
    // Hide / show ports of the node(s). These change which ports are exposed (as the Ports
    // form's eye does), they do not just fold the card. The counted form is used when n > 0.
    hideUnconnectedPorts: 'Hide unconnected ports',
    hideUnconnectedPortsCount: ({ n }: { n: number }) => `Hide unconnected ports (${n})`,
    showHiddenPorts: 'Show hidden ports',
    showHiddenPortsCount: ({ n }: { n: number }) => `Show hidden ports (${n})`,
    // A port's menu: wire it to a port on another node, from a picker.
    connectTo: 'Connect to…',
    // A port's menu: publish it in the workflow interface, rename or unpublish it.
    exposeInput: 'Expose as workflow input…',
    exposeOutput: 'Expose as workflow output…',
    renameInterfaceEntry: 'Rename…',
    removeInterfaceEntry: 'Remove from interface',
    // Key hints shown beside an entry, as key glyphs.
    shortcutEnter: '↵',
    shortcutDelete: '⌫',
    shortcutTidyNode: '⇧S',
    shortcutTidyLayout: '⇧⌥T'
  },

  // The "Connect to…" picker opened from a port's menu.
  connectTo: {
    title: ({ port }: { port: string }) => `Connect ${port} to…`,
    searchLabel: 'Search ports',
    searchPlaceholder: `Search by ${step}, port or type…`,
    listLabelInput: 'Input ports to connect to',
    listLabelOutput: 'Output ports to connect from',
    groupCompatible: 'Compatible',
    groupOther: 'Other types',
    // A pair that already has a wire between exactly these two ports.
    connected: 'Connected',
    // An input that already receives a wire; connecting adds another.
    wired: 'Wired',
    noPorts: `No other ${step} has a port to connect to.`,
    noMatches: 'No ports match your search.',
    popoverLabel: 'Connect to a port',
    // Screen-reader text for rows that are only marked visually.
    optionCurrent: 'current',
    optionTaken: 'already taken'
  },

  // The Run button in the canvas toolbar (Edit mode).
  runButton: {
    label: 'Run',
    title: 'Run this workflow',
    // Toast when the run could not start and the server gave no message.
    failed: 'The run could not be started.',
    // Info toast when the run was accepted but waits for the site's queue.
    queued: "The run is queued. It starts when the site's queue runs (cron).",
    // Info toast when the editor is locked and the workflow has unsaved changes.
    lockedUnsaved: 'The editor is locked, so unsaved changes are not part of this run.'
  },

  // The form Run opens for a workflow that has inputs.
  runInputsDialog: {
    title: ({ name }: { name: string }) => `Run ${name}`,
    close: 'Close the run form',
    // Shown under the Run button when required inputs are empty; names the inputs.
    missing: ({ names }: { names: string }) => `Fill in the required inputs first: ${names}.`,
    // Shown when an input holds text that is not the JSON its type needs.
    invalid: ({ names }: { names: string }) => `These inputs are not valid: ${names}.`
  },

  // The run bar on the Edit canvas: shown only while a run exists.
  runBar: {
    label: 'Run',
    running: 'Running',
    // A run that is queued while no worker has picked it up.
    waitingForWorker: 'Waiting for a worker',
    waiting: 'Waiting',
    failed: 'Failed',
    done: 'Done',
    stopped: 'Stopped',
    stop: 'Stop',
    stopLabel: 'Stop the run',
    open: 'Open',
    openLabel: 'Open the run in Test mode',
    openRun: 'Open run',
    // The same link once the run has ended: the run page shows what it produced.
    viewResult: 'View result',
    viewResultTitle: 'Open the run page to see its result',
    openRunTitle: 'Open the run page',
    askAssistant: 'Ask the Assistant',
    askAssistantLabel: 'Ask the Assistant about this run',
    // Read out politely when the status changes.
    announce: {
      running: 'Run started.',
      waitingForWorker: 'Run is waiting for a worker.',
      waiting: 'Run is waiting for you.',
      failed: 'Run failed.',
      done: 'Run finished.',
      stopped: 'Run stopped.'
    }
  },

  // The Doctor: the Problems indicator in the navbar, its popover and the badges on nodes.
  doctor: {
    // A repair names something that is no longer there.
    missingStep: ({ id }: { id: string }) => `The workflow has no ${step} "${id}".`,
    missingWire: ({ id }: { id: string }) => `The workflow has no ${wire} "${id}".`,
    trigger: ({ count }: { count: number }) => (count === 1 ? '1 problem' : `${count} problems`),
    triggerTitle: 'Problems found in this workflow',
    checking: 'Checking...',
    unavailable: 'Check unavailable',
    unavailableTitle: 'The problem check could not run. It tries again after your next change.',
    retry: 'Retry',
    title: 'Problems',
    listLabel: 'Problems in this workflow',
    severity: { error: 'Error', warning: 'Warning', info: 'Note' },
    // A node name in a problem row: it selects the node on the canvas.
    selectNode: ({ name }: { name: string }) => `Select ${name} on the canvas`,
    // The node badge's hover text and accessible name.
    badge: ({ severity, count }: { severity: string; count: number }) =>
      count === 1 ? `${severity}: 1 problem` : `${severity}: ${count} problems`,
    port: ({ port }: { port: string }) => `port ${port}`,
    workflowWide: 'Whole workflow',
    chooseLabel: 'Choose',
    choosePlaceholder: 'Choose\u2026',
    applying: 'Applying\u2026',
    // Destructive remedies ask first, inline.
    confirm: 'This removes something. Apply it?',
    confirmApply: 'Apply',
    confirmCancel: 'Cancel',
    applyLabel: ({ remedy, problem }: { remedy: string; problem: string }) =>
      `${remedy}: ${problem}`,
    notice: {
      gone: 'That problem is already gone.',
      changed: 'The workflow changed in the meantime. It was checked again.',
      empty: 'That fix would change nothing.',
      failed: ({ message }: { message: string }) => `The fix could not be applied. ${message}`
    },
    dismissNotice: 'Dismiss',
    // A remedy the editor applied by itself: the toast names what it did.
    autoDone: ({ label }: { label: string }) => `Done: ${label}`,
    undo: 'Undo'
  },

  // The Runs list in Test mode: a popover from the canvas toolbar.
  runsList: {
    trigger: 'Runs',
    triggerTitle: 'Past runs of this workflow',
    // The trigger while a past run is shown: "Run · Failed · Yesterday 15:54".
    shown: ({ status, time }: { status: string; time: string }) =>
      `Run · ${status}${time ? ` · ${time}` : ''}`,
    shownTitle: 'Run shown on the canvas',
    clearShown: 'Stop showing this run',
    title: 'Runs',
    listLabel: 'Runs of this workflow',
    loading: 'Loading runs…',
    loadError: 'Could not load the runs.',
    retry: 'Try again',
    empty: 'No runs yet',
    emptyHint: 'Runs of this workflow show up here.',
    today: 'Today',
    yesterday: 'Yesterday',
    loadMore: 'Load more',
    loadingMore: 'Loading…',
    openAdmin: 'Open in admin',
    openAdminRun: 'Open this run in admin',
    // A row is a button: its name says what it opens.
    openRun: ({ id, status, time }: { id: string; status: string; time: string }) =>
      `Show run ${id} (${status}${time ? `, ${time}` : ''}) on the canvas`,
    rerun: 'Re-run',
    rerunLabel: ({ id }: { id: string }) => `Re-run run ${id}`,
    cancel: 'Cancel',
    cancelLabel: ({ id }: { id: string }) => `Cancel run ${id}`,
    actionFailed: 'The action failed.',
    status: {
      pending: 'Queued',
      running: 'Running',
      paused: 'Paused',
      interrupted: 'Waiting',
      completed: 'Done',
      failed: 'Failed',
      cancelled: 'Cancelled'
    },
    jobsFailed: ({ n }: { n: number }) => `${n} failed`
  },

  // The inspector tabs of a node in Test mode, and the Last run tab.
  nodeInspector: {
    tabsLabel: `${Step} tabs`,
    config: 'Config',
    ports: 'Ports',
    execution: 'Execution',
    lastRun: 'Last run',
    notRun: `This ${step} has not run in the run you are viewing.`,
    running: 'Running now…',
    waiting: 'Waiting for a decision in the conversation.',
    noRunShown: 'No run to show yet. Send a message or run the workflow.',
    status: 'Status',
    duration: 'Duration',
    started: 'Started',
    finished: 'Finished',
    tokens: 'Tokens',
    input: 'Input',
    output: 'Output',
    error: 'Error',
    executions: ({ n }: { n: number }) => `Ran ${n} times in this run. Showing the last.`,
    expand: 'Show all',
    collapse: 'Show less',
    askAssistant: 'Ask the Assistant about this run',
    statuses: {
      idle: 'Idle',
      pending: 'Pending',
      running: 'Running',
      completed: 'Completed',
      failed: 'Failed',
      cancelled: 'Cancelled',
      skipped: 'Skipped',
      paused: 'Paused',
      interrupted: 'Waiting'
    }
  },

  layout: {
    // Sidebar/main-region landmarks.
    componentsSidebar: 'Components sidebar',
    // Palette item: click or Enter adds the node.
    addNode: ({ name }: { name: string }) => `Add ${name}`,
    // Edit mode's left slot: Library | Assistant. Not "Steps": it holds notes and captions too.
    nodesTab: 'Library',
    workflowCanvas: 'Workflow canvas',
    // The swap panel: connections with no row to map, and a swap that did not go through.
    swapLost: `${Wires} that cannot be kept`,
    swapRefused: ({ error }: { error: string }) => `The ${step} was not swapped. ${error}`,
    // The skip link at the start of the editor.
    skipToCanvas: 'Skip to the canvas',
    executionLogs: 'Execution logs sidebar',
    settingsCategories: 'Settings categories',
    zoomLevelsTitle: 'Zoom levels',
    zoomLevelsHelp: `Draw simpler ${steps} as you zoom out. The full ${step} shows above the first level that is on.`,
    searchComponents: 'Search components',
    commandConsole: 'Command Console (`)',
    // Under the console's help: its commands use the words of the graph.
    consoleWords: `${Steps} and ${terms.note.many} are nodes here; ${wires} are edges.`,
    // The slim strip along the canvas's bottom edge that opens the Console.
    consoleStrip: 'Console',
    consoleStripHint: 'Press ` to toggle the Console',
    consoleExamplesLabel: 'Try',
    backToConfiguration: 'Back to configuration',
    // Resize handle labels — keyboard users tab to these.
    resizeLeftSidebar: 'Resize left sidebar',
    resizeRightSidebar: 'Resize right sidebar',
    resizeWorkflowSheet: 'Resize workflow settings',
    resizeBottomPanel: 'Resize bottom panel',
    expandSidebar: 'Expand sidebar',
    collapseSidebar: 'Collapse sidebar',
    // Test mode on a narrow screen: the Playground is a drawer over the canvas.
    showPlayground: 'Show Playground',
    hidePlayground: 'Hide Playground',
    // Test mode: the node library as a popover (N).
    nodeLibrary: 'Library',
    closePlaygroundModal: 'Close playground modal',
    closeLogsSidebar: 'Close logs sidebar',
    closeConfigPanel: 'Close panel',
    closeConsole: 'Close console',
    swapNode: `Swap ${step}`,
    swapNodeTitle: `Swap ${step} type`,
    popOutConfig: 'Pop out configuration',
    popOutConfigTitle: 'Pop out to a larger window',
    dockConfig: 'Dock configuration back to sidebar',
    dockConfigTitle: 'Dock back to sidebar',
    dockConfigButton: 'Dock back to sidebar',
    configPoppedOut: 'Configuration is open in a larger window.',
    backToNodeSelection: `Back to ${step} selection`,
    loadSession: ({ name }: { name: string }) => `Load session: ${name}`
  },

  // What a screen reader hears on the canvas.
  canvas: {
    selectHelp: `Press enter or space to select ${a(step)}. Press delete to remove it and escape to cancel.`,
    selectAndMoveHelp: `Press enter or space to select ${a(step)}. You can then use the arrow keys to move the ${step} around. Press delete to remove it and escape to cancel.`,
    moved: ({ direction, x, y }: { direction: string; x: number; y: number }) =>
      `Moved ${direction}. New position, x: ${x}, y: ${y}`,
    wireHelp: `Press enter or space to select ${a(wire)}. You can then press delete to remove it or escape to cancel.`,
    wire: ({ from, to }: { from: string; to: string }) => `${Wire} from ${from} to ${to}`,
    port: 'Port'
  },

  // The list of step types: the sidebar, the swap picker, loading it.
  library: {
    loading: `Loading ${step} types`,
    load: `Load ${step} types`,
    unavailable: ({ error }: { error: string }) =>
      `API Error: ${error}. No ${step} types available.`,
    empty: `No ${step} types available`,
    emptyHint: `${Step} type definitions will appear here`,
    search: `Search ${step} types`,
    searchPlaceholder: `Search ${step} types…`,
    noMatches: `No matching ${step} types found`
  },

  // The rows of the workflow's details, and the form of a node without settings.
  details: {
    steps: Steps,
    wires: Wires,
    // `kind` is the term of what is open: a step, a note, a caption or an item.
    noConfig: ({ kind = step }: { kind?: string }) =>
      `No configuration options available for this ${kind}.`
  },

  // The browser's question before a delete; `what` is all of it, counted by kind.
  deleteQuestion: ({ what }: { what: string }) => `Delete ${what}?`,

  // Swapping a step for one of another type.
  swap: {
    title: 'Swap Mapping',
    from: 'From',
    to: 'To',
    current: 'Current:',
    upgradeAvailable: 'Upgrade Available',
    inputs: 'Inputs',
    outputs: 'Outputs',
    configHeading: 'Configuration',
    dynamicPortsDropped: 'Dynamic inputs, outputs and branches are not carried over.',
    // How the new port was found.
    match: {
      id: 'ID match',
      name: 'Name match',
      type: 'Type match',
      manual: 'Manual',
      unmapped: 'No match'
    },
    newPortFor: ({ port }: { port: string }) => `New port for ${port}`,
    portInUse: '(in use)',
    resetPort: 'reset',
    keptAsIs: 'Kept as is',
    cancel: 'Cancel',
    confirm: 'Confirm Swap',
    confirmWithLoss: 'Swap Anyway',
    // The undo step a swap leaves.
    historyEntry: ({ from, to }: { from: string; to: string }) => `Swap ${step}: ${from} → ${to}`,
    dropWire: `(Drop ${wire})`,
    nothingToMap: `No ${wires} or config to map.`,
    wiresHeading: Wires,
    carryOver: 'Carry over',
    carryOverHelp: `keeps the value from your current ${step}.`,
    useDefault: 'Use default',
    useDefaultHelp: `resets to the new ${step}'s default value.`,
    lost: ({ n }: { n: number }) => `${n} ${n === 1 ? wire : wires} will be lost`,
    swapAnyway: ({ n }: { n: number }) =>
      `Swap anyway — ${n} ${n === 1 ? wire : wires} will be lost`,
    duplicateStep: ({ id }: { id: string }) => `Two ${steps} have the ID "${id}"`,
    duplicateWire: ({ id }: { id: string }) => `Two ${wires} have the ID "${id}"`,
    wireWithoutStart: ({ id, at }: { id: string; at: string }) =>
      `The ${wire} "${id}" starts at ${a(step)} that is not there ("${at}")`,
    wireWithoutEnd: ({ id, at }: { id: string; at: string }) =>
      `The ${wire} "${id}" ends at ${a(step)} that is not there ("${at}")`
  },

  logs: {
    title: 'Execution Logs',
    titleOf: ({ label }: { label: string }) => `Logs: ${label}`,
    total: 'Total log entries',
    shown: ({ n, total }: { n: number; total: number }) => `${n} of ${total} log entries`,
    empty: 'No execution logs yet',
    // No line of the chosen level.
    noneShown: 'No logs to display',
    filterAll: ({ n }: { n: number }) => `All (${n})`,
    filterInfo: ({ n }: { n: number }) => `Info (${n})`,
    filterWarning: ({ n }: { n: number }) => `Warning (${n})`,
    filterError: ({ n }: { n: number }) => `Error (${n})`,
    clear: 'Clear',
    export: 'Export',
    exportHint: 'Export logs',
    closeHint: 'Close logs sidebar (Esc)',
    // Behind a line of the exported log.
    ofNode: ({ kind = step, label, id }: { kind?: string; label: string; id: string }) =>
      `(${capitalized(kind)}: ${label}, ${id})`,
    // The step has left the workflow, or this list does not know its name.
    ofNodeId: ({ id }: { id: string }) => `(${Step}: ${id})`,
    emptyForStep: `No logs available for this ${step}`,
    columnStep: Step
  },

  // The editor settings. `…Help` is the line under a row's title.
  settingsPanel: {
    categories: {
      theme: 'Theme',
      editor: 'Editor',
      ui: 'UI',
      behavior: 'Behavior',
      api: 'API'
    },
    colorScheme: 'Color scheme',
    colorSchemeHelp: 'Choose your preferred color scheme',
    showGrid: 'Show grid',
    showGridHelp: 'Display grid lines on the canvas',
    snapToGrid: 'Snap to grid',
    gridSize: 'Grid size',
    layoutGapX: 'Layout gap between columns',
    layoutGapXHelp:
      'Space kept between cards side by side by Tidy up and the layout commands. Rounded to 20 px.',
    layoutGapY: 'Layout gap between stacked cards',
    layoutGapYHelp:
      'Space kept between cards one above the other by Tidy up and the layout commands. Rounded to 20 px.',
    showMinimap: 'Show minimap',
    showMinimapHelp: 'Display navigation minimap',
    defaultZoom: 'Default zoom',
    defaultZoomHelp: 'Initial zoom level (1 = 100%)',
    fitViewOnLoad: 'Fit view on load',
    fitViewOnLoadHelp: 'Automatically fit workflow to view when loading',
    proximityConnect: 'Proximity connect',
    proximityDistance: 'Proximity distance',
    proximityDistanceHelp: 'Distance threshold in pixels for proximity connect',
    showDescriptions: 'Show descriptions',
    sidebarCollapsed: 'Start with sidebar collapsed',
    compactMode: 'Compact mode',
    compactModeHelp: 'Use compact UI with smaller spacing',
    theme: 'Theme',
    themeHelp: 'Visual style and layout of the editor',
    consolePlacement: 'Console',
    consolePlacementHelp: 'Where the console opens',
    autoSave: 'Auto-save',
    autoSaveHelp: 'Automatically save changes',
    autoSaveInterval: 'Auto-save interval',
    autoSaveIntervalHelp: 'Time between auto-saves in milliseconds',
    storeDrafts: 'Keep drafts in this browser',
    undoHistoryLimit: 'Undo history limit',
    undoHistoryLimitHelp: 'Maximum number of undo steps (0 to disable)',
    confirmDelete: 'Confirm before deleting',
    assistantMode: 'AI Assistant mode',
    assistantModeHelp:
      'Tools: the assistant calls the editor tools in a loop and asks before changing the workflow. ' +
      'Text (legacy): one reply with a command block you apply by hand. ' +
      'Tools needs a backend that supports tool-calling turns; otherwise the panel falls back to Text.',
    assistantAutoRetry: 'AI Assistant auto-retry',
    assistantAutoRetryHelp: 'Automatically ask the AI to self-correct when commands fail',
    assistantLayout: 'AI Assistant layout changes',
    timeout: 'Request timeout',
    timeoutHelp: 'API request timeout in milliseconds',
    retryEnabled: 'Retry failed requests',
    retryEnabledHelp: 'Automatically retry failed requests',
    retryAttempts: 'Retry attempts',
    retryAttemptsHelp: 'Maximum number of retry attempts',
    cacheEnabled: 'Cache responses',
    cacheEnabledHelp: 'Cache API responses for better performance',
    // Where a panel opens.
    placement: { sidebar: 'Right sidebar', modal: 'Modal window', below: 'Bottom panel' },
    assistantModes: { tools: 'Tools', dsl: 'Text (legacy)' },
    zoomOutline: 'Outline',
    zoomGlyph: 'Glyph',
    zoomMap: 'Map',
    zoomStartsBelow: ({ n }: { n: number }) => `Starts below ${n}%`,
    zoomStartsBelowLabel: ({ level }: { level: string }) => `${level} starts below`,
    resetToDefaults: 'Reset to defaults',
    confirmReset: 'Confirm reset',
    resetQuestion: 'Reset to defaults?',
    resetTabQuestion: ({ tab }: { tab: string }) => `Reset ${tab} settings?`,
    reset: 'Reset',
    resetTab: 'This tab',
    resetAll: 'All settings',
    cancel: 'Cancel',
    sync: 'Sync to Cloud',
    syncing: 'Syncing...',
    syncHelp: 'Sync settings to cloud',
    close: 'Close',
    snapToGridHelp: `Snap ${steps} and ${terms.note.many} to the grid when dragging`,
    gridSizeHelp: `Grid cell size in pixels. Both sizes keep ${wires} able to line up straight between ${steps}.`,
    proximityConnectHelp: `Auto-connect compatible ports when dragging ${steps} near each other`,
    showDescriptionsHelp: `Show each ${step}'s description under its title. Without it, descriptions appear when you hover a title or a port.`,
    sidebarCollapsedHelp: 'Start with the library collapsed. Drag its edge to resize it.',
    configPlacement: `${Step} settings placement`,
    configPlacementHelp: `Where ${step} settings open in Edit mode. Workflow settings always open as a floating sheet.`,
    storeDraftsHelp:
      'Keep unsaved workflow drafts in browser storage so they survive page reloads. ' +
      `Warning: drafts (including the settings of ${steps}) may stay stored on this ` +
      'device even after the tab or browser is closed, until they are saved or cleared. ' +
      'Turn off on shared devices.',
    confirmDeleteHelp: 'Show confirmation before deleting',
    assistantLayoutHelp:
      `Let the AI assistant re-arrange the ${steps} (layout auto / layout beautify / layout node beautify, ` +
      'and setting or tidying swimlanes). ' +
      'Turn off to keep a hand-crafted layout — those commands are then skipped and ' +
      'the rest of the batch still applies.',
    zoomOutlineHelp: `Zoomed out, ${a(step)} keeps its title and shows ports as bars.`,
    zoomGlyphHelp: `Zoomed further out, ${a(step)} is its icon and title.`,
    zoomMapHelp: `At the far end, ${a(step)} is a coloured block with its icon.`
  },

  chat: {
    // AIChatPanel labels.
    aiAssistant: 'AI Assistant',
    requiresBackend: 'AI Assistant requires backend configuration',
    loadWorkflow: 'Load a workflow to start chatting',
    helpBuild: 'Ask the AI to help build your workflow',
    // Empty-state shortcuts: the chip label is also the prompt sent.
    suggestionsLabel: 'Suggestions',
    suggestions: [
      'Explain this workflow',
      'Add error handling',
      'Summarise what this does'
    ] as readonly string[],
    placeholder: 'Describe a change…',
    send: 'Send message',
    // The run attached to the Assistant, above the composer.
    attach: {
      add: 'Attach a run',
      chipLabel: 'Attached run',
      detach: 'Remove the attached run',
      listLabel: 'Runs of this test session',
      empty: 'No runs yet. Run the workflow in Test mode first.',
      unavailable: 'This server does not list runs.',
      run: ({ id }: { id: string }) => `Run #${id}`,
      failed: 'failed',
      stale: 'older version',
      staleTitle: 'The workflow has changed since this run.',
      statuses: {
        pending: 'running',
        running: 'running',
        waiting: 'waiting',
        interrupted: 'waiting',
        done: 'done',
        completed: 'done',
        failed: 'failed',
        stopped: 'stopped',
        cancelled: 'stopped',
        unknown: 'unknown'
      }
    },
    autoRetry: ({ attempt, max }: { attempt: number; max: number }) =>
      `Auto-retrying (attempt ${attempt}/${max})…`,
    // Tool-calling turns (tools mode).
    tools: {
      /** A tool's label while it runs and once it is done, by tool id. */
      verbs: {
        list_nodes: { running: 'Reading workflow', done: 'Read workflow' },
        list_edges: { running: `Reading ${wires}`, done: `Read ${wires}` },
        list_types: { running: `Listing ${step} types`, done: `Listed ${step} types` },
        describe_type: { running: `Reading ${step} type`, done: `Read ${step} type` },
        search_types: { running: `Searching ${step} types`, done: `Searched ${step} types` },
        get_config: { running: 'Reading config', done: 'Read config' },
        info: { running: 'Reading workflow info', done: 'Read workflow info' },
        view: { running: 'Viewing', done: 'Viewed' },
        add_node: { running: 'Adding to the workflow', done: 'Added to the workflow' },
        delete_node: { running: 'Deleting from the workflow', done: 'Deleted from the workflow' },
        rename_node: { running: 'Renaming', done: 'Renamed' },
        move_node: { running: 'Moving', done: 'Moved' },
        swap_node: { running: `Swapping ${step}`, done: `Swapped ${step}` },
        set_config: { running: 'Setting config', done: 'Set config' },
        connect: { running: 'Connecting', done: 'Connected' },
        disconnect_ports: { running: 'Disconnecting', done: 'Disconnected' },
        disconnect_node: { running: 'Disconnecting', done: 'Disconnected' },
        bus_create: { running: 'Drawing bus', done: 'Drew bus' },
        bus_put: { running: 'Putting on bus', done: 'Put on bus' },
        bus_take_off: { running: 'Taking off bus', done: 'Took off bus' },
        bus_plug: { running: 'Plugging in bus', done: 'Plugged in bus' },
        bus_rename: { running: 'Renaming bus', done: 'Renamed bus' },
        bus_delete: { running: 'Deleting bus', done: 'Deleted bus' },
        set_lanes: { running: 'Arranging lanes', done: 'Arranged lanes' },
        move_to_lane: { running: 'Moving to lane', done: 'Moved to lane' },
        undo: { running: 'Undoing', done: 'Undid' },
        redo: { running: 'Redoing', done: 'Redid' },
        auto_layout: { running: 'Arranging layout', done: 'Arranged layout' },
        beautify_layout: { running: 'Tidying layout', done: 'Tidied layout' },
        inspect_node_layout: { running: 'Inspecting layout', done: 'Inspected layout' },
        beautify_node: { running: 'Tidying', done: 'Tidied' },
        batch: { running: 'Applying changes', done: 'Applied changes' },
        save: { running: 'Saving', done: 'Saved' },
        run: { running: 'Starting run', done: 'Started run' },
        run_status: { running: 'Checking run', done: 'Checked run' }
      } as Record<string, { running: string; done: string }>,
      /** A tool with no label of its own. */
      verbFallback: ({ tool, phase }: { tool: string; phase: 'running' | 'done' }) =>
        phase === 'running' ? `Running ${tool}` : `Ran ${tool}`,
      /**
       * @deprecated Not used since the step rows (`verbs`, `used`); kept so 2.11.0 overrides
       * keep type-checking. Removed in 3.0.
       */
      reading: ({ tool, detail }: { tool: string; detail: string }) =>
        detail ? `Reading: ${tool} ${detail}` : `Reading: ${tool}`,
      /** @deprecated Not used (see `reading`). Removed in 3.0. */
      read: ({ tool, detail }: { tool: string; detail: string }) =>
        detail ? `Read: ${tool} ${detail}` : `Read: ${tool}`,
      /** @deprecated Not used (see `reading`). Removed in 3.0. */
      applied: ({ tool, detail }: { tool: string; detail: string }) =>
        detail ? `Applied: ${detail}` : `Done: ${tool}`,
      /** The row while the reply is still coming. */
      thinking: 'Thinking…',
      /**
       * The row of a call that waits on the person; the call's own label follows it.
       * A 2.11.0 override written as `({ tool }) => string` is still honoured (deprecated; 3.0
       * takes strings only).
       */
      awaitingApproval: 'Waiting for your approval',
      /** Title of the approval dialog when the assistant, not a browser agent, asks. */
      confirmTitle: ({ name }: { name: string }) => `The assistant wants to change “${name}”`,
      /**
       * A call the person turned down; its action follows. A 2.11.0 override written as
       * `({ tool }) => string` is still honoured (deprecated; 3.0 takes strings only).
       */
      rejected: 'Rejected',
      /** A call that failed: `Adding node failed`, the error follows. */
      failed: ({ action }: { action: string }) => `${action} failed`,
      /** The fold of a finished turn: `Used 4 tools · 1.6 s`, `Used 4 tools · 1 failed · 1.6 s`. */
      used: ({
        count,
        problems,
        duration
      }: {
        count: number;
        problems: number;
        duration: string;
      }) =>
        [
          `Used ${count} ${count === 1 ? 'tool' : 'tools'}`,
          problems > 0 ? `${problems} failed` : '',
          duration
        ]
          .filter(Boolean)
          .join(' · '),
      rounds: ({ count }: { count: number }) =>
        `${count} ${count === 1 ? 'tool round' : 'tool rounds'}`,
      legacyFallback:
        'This backend does not support tool-calling turns; using the text mode for this session.',
      aborted: ({ reason }: { reason: string }) => `Stopped: ${reason}`,
      /** Deterministic warning under the reply when one or more tool calls failed this turn. */
      failedSummary: ({ count }: { count: number }) =>
        count === 1
          ? 'One tool call failed during this turn. Check the actions above before relying on the reply.'
          : `${count} tool calls failed during this turn. Check the actions above before relying on the reply.`
    },
    // CommandPreview labels.
    commandPreview: {
      ariaLabel: 'Command preview',
      applying: 'Applying…',
      applied: 'Applied',
      dismissed: 'Dismissed',
      applyAll: 'Apply All',
      cancel: 'Cancel',
      layoutSkipped: 'Skipped — AI layout changes are disabled in Settings'
    }
  },

  playground: {
    chat: {
      placeholder: 'Type your message...',
      predefinedRun: 'Run workflow'
    },
    // Shown when the workflow's Playground settings bind no chat (and no
    // deprecated interface `turn` does): the form or Run still work.
    chatNotSetUp: 'No chat yet. Pick the input the message goes to in Playground settings.',
    // Shown when a message input is bound but no reply is: the run completes
    // and nothing prints.
    chatHalfSet:
      'Nothing will reply here. Pick the results that print as replies in Playground settings.',
    // The form a workflow's interface inputs render as (inputs without a chat
    // turn; the session fills the others).
    inputForm: {
      title: 'Inputs',
      fillFromLast: 'Fill from last run',
      fillFromLastTitle: 'Fill the inputs with what the last run was started with',
      runsTitle: 'Earlier runs',
      runsLabel: 'Earlier runs of this session',
      useRun: ({ summary }: { summary: string }) => `Fill the inputs with: ${summary}`,
      folded: 'Inputs',
      foldedCount: ({ filled, total }: { filled: number; total: number }) =>
        `${filled} of ${total} filled`,
      foldedShow: 'Show the inputs',
      foldedHide: 'Hide the inputs',
      jsonHint: 'JSON',
      missingRequired: ({ names }: { names: string }) => `Fill in the required inputs: ${names}`,
      invalidJson: ({ names }: { names: string }) => `Not valid JSON for its type: ${names}`
    },
    states: {
      newSessionTitle: 'New session',
      newSessionText: 'Test your flow with a prompt',
      processing: 'Processing...',
      viewOnlyHelp: 'View-only mode. Workflow execution is controlled externally.'
    },
    // Slash commands — the composer's out-of-band control lane. Feedback is
    // transient UI, never a session message: control traffic must not enter
    // conversation history, or it feeds back into the next turn's input.
    commands: {
      unknown: ({ name }: { name: string }) => `Unknown command: /${name}`,
      unknownWithSuggestions: ({ name, suggestions }: { name: string; suggestions: string }) =>
        `Unknown command: /${name}. Did you mean ${suggestions}?`,
      unavailable: ({ name }: { name: string }) => `/${name} is not supported by this backend`,
      needsSession: ({ name }: { name: string }) => `/${name} needs an active session`,
      helpHeading: 'Available commands',
      helpEscapeHint: 'To send a message starting with a slash, type it twice: //like this',
      // Display text for each command, shown by `/help` and by the palette.
      // Lives here rather than in the command registry so translators reach it
      // through the same channel as everything else; the registry keeps only
      // the structural facts (does it take arguments, is it available).
      catalog: {
        help: { usage: '/help', summary: 'List the commands available here' },
        run: {
          usage: '/run [--input=value ...]',
          summary: 'Start a run, optionally with named inputs'
        },
        new: { usage: '/new', summary: 'Start a new session' },
        stop: { usage: '/stop', summary: 'Stop what this session is running' },
        reset: { usage: '/reset', summary: 'Reset a stuck session to idle' },
        delete: { usage: '/delete', summary: 'Delete the current session' },
        pause: { usage: '/pause [reason]', summary: 'Ask the active run to pause' },
        resume: { usage: '/resume [reason]', summary: 'Resume the paused run' },
        cancel: { usage: '/cancel [reason]', summary: 'Cancel the active run — cannot be undone' }
      },
      dismiss: 'Dismiss',
      stopped: 'Execution stopped',
      reset: 'Session reset',
      created: 'New session created',
      deleted: 'Session deleted',
      failed: ({ name, error }: { name: string; error: string }) => `/${name} failed: ${error}`,
      // Pipeline signals. Wording matters: a backend acknowledges a signal
      // before acting on it, so these say "requested" and let the status poll
      // report the real state. Claiming "Paused" on acknowledgement would be
      // wrong exactly when the current step is slow.
      needsRun: ({ name }: { name: string }) => `/${name} needs an active run`,
      signalPending: ({ signal }: { signal: string }) =>
        `A ${signal} is already pending for this run`,
      pauseRequested: `Pause requested — finishing the current ${step}`,
      resumeRequested: 'Resume requested',
      cancelRequested: `Cancel requested — finishing the current ${step}`,
      refusedTerminal: ({ name }: { name: string }) => `Cannot ${name}: the run already finished`,
      refusedDuplicate: 'A signal is already pending for this run',
      refusedNotPaused: 'Nothing to resume — this run is not paused',
      refusedNotFound: 'That run no longer exists',
      refusedForbidden: ({ name }: { name: string }) =>
        `You do not have permission to ${name} this run`,
      refusedOther: ({ name, error }: { name: string; error: string }) =>
        `/${name} refused: ${error}`,
      // Launch. Bad inputs and an invalid workflow are separated on purpose —
      // one is the caller's to fix, the other is an authoring problem.
      runStarted: 'Run started',
      runInvalidInput: ({ error }: { error: string }) => `Cannot start: ${error}`,
      runInvalidWorkflow: ({ error }: { error: string }) =>
        `Cannot start — this workflow has errors: ${error}`,
      runInvalidWorkflowDetail: ({ locator, message }: { locator: string; message: string }) =>
        locator ? `  • ${locator}: ${message}` : `  • ${message}`
    },
    actions: {
      stopTitle: 'Stop execution',
      stop: 'Stop',
      sendTitle: 'Send message',
      send: 'Send',
      runTitle: 'Run workflow',
      runWaitingTitle: 'Waiting for workflow to be ready...',
      run: 'Run',
      // The editor's Playground while the workflow has unsaved edits: the
      // action saves first, then goes.
      saveAndSend: 'Save & send',
      saveAndSendTitle: 'Save the workflow, then send the message',
      // Under the composer while the workflow has unsaved edits.
      saveFirstHint: 'Unsaved edits: sending saves the workflow first.',
      saveAndRun: 'Save & run',
      saveAndRunTitle: 'Save the workflow, then run it',
      saving: 'Saving…'
    },
    // Shown in the conversation where the workflow was saved (a new version).
    versionDivider: 'Saved — new version',
    // Save & send, when the save did not happen: nothing is sent.
    saveFailed: ({ message }: { message: string }) =>
      `Not sent: the workflow was not saved. ${message}`,
    saveNotDone: 'Not sent: the workflow was not saved.',
    // A run or test session needs a saved workflow and there is none yet.
    saveFirst: 'Save the workflow first: a test session needs a saved workflow.',
    // Message author labels.
    roles: {
      you: 'You',
      assistant: 'Assistant',
      system: 'System',
      log: 'Log',
      message: 'Message'
    },
    // Badges for messages posted by a component other than the person or
    // the workflow (the message `origin`). user/workflow are never badged.
    origins: {
      user: 'User',
      workflow: 'Workflow',
      engine: 'Engine',
      playground: 'Playground',
      interrupt: 'Interrupt',
      postedBy: ({ origin }: { origin: string }) => `Posted by: ${origin}`
    },
    /** @deprecated Unused since the steps row; log lines fold into `steps`. */
    logGroup: {
      summary: ({ count }: { count: number }) => `${count} log lines`
    },
    // One row per turn that folds the node steps: "4 steps · 46 ms · 1 waiting".
    steps: {
      summary: ({ count }: { count: number }) => `${count} ${count === 1 ? step : steps}`,
      waiting: ({ count }: { count: number }) => `${count} waiting`,
      failed: ({ count }: { count: number }) => `${count} failed`,
      tableLabel: `${Steps} of this turn`,
      columnNode: Step,
      columnStatus: 'Status',
      columnCount: 'Runs',
      columnDuration: 'Time',
      repeated: ({ count }: { count: number }) => `Ran ${count} times`,
      pendingNode: 'Waiting for input',
      // Short names for the table's status column (the pill's own are long).
      status: {
        running: 'Running',
        completed: 'Done',
        waiting: 'Waiting',
        failed: 'Failed',
        skipped: 'Skipped'
      }
    },
    // A turn the person started without typing (Run on a form or run-only
    // workflow): what its otherwise empty bubble says instead.
    emptyTurn: {
      run: 'Started a run',
      withInputs: ({ names }: { names: string }) => `Ran with ${names}`
    },
    messageTooltips: {
      nodeId: ({ id }: { id: string }) => `ID: ${id}`,
      executionDuration: 'Execution duration',
      // The node link above a reply: jumps to the node on request.
      showNodeLastRun: ({ label }: { label: string }) => `Show ${label} and its last run`
    },
    // ARIA labels for message annotations. The hierarchy trail names the
    // actual path so AT users hear "From: ForEach Loop / Greeter" rather
    // than a generic "hierarchy".
    messageAnnotations: {
      hierarchyOf: ({ path }: { path: string }) => `From: ${path}`
    },
    sessions: {
      header: 'Sessions',
      newSession: 'New Session',
      empty: 'No sessions yet',
      clickAgainToConfirm: 'Click again to confirm',
      cancel: 'Cancel',
      deleteSession: 'Delete session',
      // Relative timestamp formatting.
      justNow: 'Just now',
      minutesAgo: ({ n }: { n: number }) => `${n}m ago`,
      hoursAgo: ({ n }: { n: number }) => `${n}h ago`,
      daysAgo: ({ n }: { n: number }) => `${n}d ago`
    },
    executionConsole: {
      /** @deprecated The console no longer draws a header row. */
      header: 'Execution',
      noExecutionTitle: 'No execution yet',
      noExecutionText:
        'Create or select a session below, then run your workflow to see execution output here.',
      /** @deprecated The "Ready to run" state is gone; an empty session shows nothing. */
      readyTitle: 'Ready to run',
      /** @deprecated See `readyTitle`. */
      readyText:
        'Use the controls below to start the workflow. Output and interactive prompts will appear here.',
      newSession: 'New session'
    },
    // The docked Playground's header (Test mode): the history chip and the
    // overflow menu. One line under each action says when it is needed.
    header: {
      history: 'Conversation and run history',
      noConversation: 'New conversation',
      conversations: 'Conversations',
      runs: 'Runs',
      newConversation: 'New conversation',
      newConversationHint: 'The current one stays on the sessions page',
      noRuns: 'No runs yet',
      noRunsHint: 'Send a message or press Run to make one',
      run: ({ number }: { number: number }) => `Run ${number}`,
      staleRun: 'older version',
      currentRun: 'shown',
      moreActions: 'More actions',
      showSteps: `Expand ${steps} by default`,
      showStepsHint: `Each turn shows its ${steps} open instead of one folded row`,
      jsonView: 'JSON view',
      jsonViewHint: 'Edit the inputs as JSON',
      refresh: 'Refresh',
      refreshHint: 'If a run looks stuck. It also refreshes on focus.',
      reset: 'Reset stuck session',
      resetHint: "Clears the session's state when a run cannot continue",
      playgroundSettings: 'Playground settings',
      playgroundSettingsHint: 'What the chat fills and what it prints'
    },
    jsonInput: {
      label: 'Inputs as JSON',
      invalid: 'Not valid JSON: the form keeps its last good values.',
      notObject: 'The inputs must be a JSON object.'
    },
    controlPanel: {
      sessionsLabel: 'Session',
      noSession: 'No session',
      switchSession: 'Switch session',
      newSession: 'New session',
      pipeline: 'Pipeline',
      showPipeline: 'Show pipeline',
      hidePipeline: 'Hide pipeline',
      refresh: 'Refresh',
      refreshTitle: 'Refresh status',
      // No longer shown (the docked header's menu has `header.playgroundSettings`); kept so host overrides still type-check.
      openPlaygroundSettings: 'Playground settings',
      logs: 'Logs',
      showLogs: 'Show log messages',
      hideLogs: 'Hide log messages',
      deleteSession: 'Delete session',
      messageStreamLabel: 'Execution output'
    }
  },

  nodes: {
    // Tooltip and accessible name of the gear on a node card.
    configure: `Configure ${step}`,
    // The gear on an item, a host's own type that cannot run; `kind` is its term.
    configureOther: ({ kind }: { kind: string }) => `Configure ${kind}`,
    configureTool: 'Configure tool',
    configureIdea: 'Configure idea',
    notes: {
      placeholder: 'Add your notes here...',
      types: {
        info: 'Info',
        warning: 'Warning',
        success: 'Success',
        error: 'Error',
        default: 'Note'
      },
      processing: 'Processing...',
      errorOccurred: 'Error occurred',
      configure: 'Configure note'
    },

    caption: {
      // Shown (dimmed) in an empty caption while it is being typed.
      placeholder: 'Caption',
      // aria-label of the text box while a caption is edited in place.
      editLabel: 'Caption text'
    },

    // SvelteFlow node aria-labels — every visible node and port needs a
    // landmark. The `name`/`title` parameter is the rendered display
    // string (already localised by the workflow author or fallback).
    graph: {
      workflowNode: ({ name }: { name: string }) => `${Step}: ${name}`,
      gatewayNode: ({ title }: { title: string }) => `Gateway: ${title}`,
      ideaNode: ({ title }: { title: string }) => `Idea: ${title}`,
      // A note, a caption or an item; `kind` is its term.
      otherNode: ({ kind, name }: { kind: string; name: string }) =>
        `${capitalized(kind)}: ${name}`,
      connectInputPort: ({ name }: { name: string }) => `Connect to ${name} input port`,
      connectOutputPort: ({ name }: { name: string }) => `Connect from ${name} output port`,
      connectBranch: ({ name }: { name: string }) => `Connect from ${name} branch`,
      // Node card tooltips: the title popover and the port tooltips.
      portRequired: 'Required',
      execIn: `Runs when the previous ${step} completes`,
      execOut: `Fires when this ${step} completes`,
      configureHint: 'Double-click to configure',
      publishedAs: ({ name }: { name: string }) => `Published as: ${name}`
    }
  },

  status: {
    // Pipeline status panel.
    pipeline: {
      refresh: 'Refresh Status',
      refreshing: 'Refreshing...',
      viewLogs: 'View Logs',
      home: 'Home',
      workflows: 'Workflows',
      workflow: 'Workflow',
      pipelines: 'Pipelines',
      pipelineCrumb: ({ id, status }: { id: string; status: string }) =>
        `Pipeline ${id} - ${status}`
    },
    // NodeStatusOverlay tooltip content. The `status` parameter is the
    // resolved status label (typically from `getStatusLabel()` so it stays
    // consistent with status icons elsewhere); the wrapper text is localized.
    overlay: {
      tooltip: ({ status }: { status: string }) => status,
      ariaLabel: ({ status }: { status: string }) => `${Step} status: ${status}`,
      // Hover detail on the status pill: how many runs sit behind it.
      runs: ({ count }: { count: number }) => `${count} runs`,
      edited: 'edited',
      editedTooltip: 'Changed since this run started. The result may be out of date.'
    }
  },

  // WorkflowInterfaceEditor — the canonical panel for authoring a workflow's
  // public contract (`Workflow.interface`). See `.claude/plans/workflow-interface.md`.
  workflowInterface: {
    // What is wrong with an entry. `entry` is its id.
    issueDangling: ({ entry }: { entry: string }) =>
      `Interface entry "${entry}" is bound to ${a(step)} or port that no longer exists in this workflow.`,
    issueDirection: ({
      entry,
      direction,
      port
    }: {
      entry: string;
      direction: string;
      port: string;
    }) =>
      `Interface ${direction} "${entry}" is bound to an ${port} port of ${a(step)}; the binding's direction must match the entry's.`,
    issueAlreadyWired: ({ entry }: { entry: string }) =>
      `Interface input "${entry}" is bound to a port that already has an incoming ${wire}; the port would receive two sources for one value.`,
    // The tag drawn beside a published port, on the canvas and in the Ports tab.
    tagAria: ({
      id,
      type,
      direction
    }: {
      id: string;
      type: string;
      direction: 'input' | 'output';
    }) => `Workflow ${direction} ${id}, ${type}`,
    tagTitle: ({ id, type }: { id: string; type: string }) => `${id} · ${type}`,
    // The popover on a hovered tag: what the name means and where it goes.
    tagTipInput: 'Workflow input',
    tagTipOutput: 'Workflow output',
    tagTipReserved: 'Trigger event',
    tagTipInputBody: ({ port, node }: { port: string; node: string }) =>
      `Whoever runs this workflow (the API, a Run workflow ${step}, an agent or the Playground) passes a value under this name. It fills ${port} on ${node}.`,
    tagTipOutputBody: ({ port, node }: { port: string; node: string }) =>
      `Whoever runs this workflow gets ${port} from ${node} back under this name.`,
    tagTipReservedBody:
      'Holds what happened when this trigger fires: the event fills this input and the run starts here. Callers cannot see or supply it.',
    tagTipRequired: 'Required',
    tagTipMismatch: ({ declared, port }: { declared: string; port: string }) =>
      `Declared ${declared}, but the port is ${port}`,
    tagTipEditHint: 'Double-click to rename · right-click for more',
    tagTipReservedHint: 'Derived from the trigger · read-only',
    // The read-only tag beside a trigger's event input (derived, MAN-26).
    reservedTagAria: ({ id, type }: { id: string; type: string }) =>
      `Trigger event input ${id}, ${type}, read-only`,
    tagNameLabel: 'Interface name',
    tagNameHint: 'Enter saves · Esc cancels',
    tagIdEmpty: 'Give it a name.',
    tagIdFormat: 'Use lowercase letters, digits, - and _ only.',
    tagIdReserved: ({ id }: { id: string }) => `"${id}" is reserved for the runtime.`,
    tagIdDuplicate: ({ id, direction }: { id: string; direction: 'input' | 'output' }) =>
      `A workflow ${direction} named "${id}" already exists.`,
    exposeInputPort: ({ port }: { port: string }) => `Expose ${port} as workflow input…`,
    exposeOutputPort: ({ port }: { port: string }) => `Expose ${port} as workflow output…`,
    renameTag: ({ id }: { id: string }) => `Rename interface entry "${id}"`,
    removeTag: ({ id }: { id: string }) => `Remove "${id}" from the interface`,
    portActions: ({ port }: { port: string }) => `Interface actions for ${port}`,
    inputsHeading: 'Inputs',
    reservedInputsHeading: 'Trigger events',
    reservedInputsHint:
      'Each trigger fills its own event input when it fires. Derived from the triggers; callers cannot supply them.',
    outputsHeading: 'Outputs',
    addInput: 'Add input',
    addOutput: 'Add output',
    idLabel: 'ID',
    nameLabel: 'Name',
    descriptionLabel: 'Description',
    dataTypeLabel: 'Data type',
    dataTypePlaceholder: 'Select a data type…',
    mixedInputHint: 'Callers can send anything. Pick a type so forms can ask for it properly.',
    noTitle: 'No title',
    namePlaceholder: 'Defaults to ID',
    typeMismatchInline: ({ portType }: { portType: string }) =>
      `Doesn't match the bound port's type (${portType}).`,
    useMatchPortType: 'Use port type',
    alreadyConnectedInline: ({ source }: { source: string }) =>
      `This port already receives a value from "${source}".`,
    requiredLabel: 'Required',
    defaultValueLabel: 'Default value',
    examplesLabel: 'Examples',
    addExample: 'Add example',
    removeExample: 'Remove example',
    bindingLabel: 'Bound port',
    bindingUnbound: 'Not bound',
    bindingChange: 'Change the bound port',
    bindingChoose: 'Choose a port to bind',
    bindingCurrent: 'Current',
    bindingUnbind: 'Unbind',
    bindingDangling: ({ nodeId, portId }: { nodeId: string; portId: string }) =>
      `${nodeId} › ${portId} (missing)`,
    moreOptions: 'More options',
    pullFromPort: 'Pull from port',
    pullFromPortTitle:
      "Fill name, data type, description, required and default from the bound port's own declaration",
    removeEntry: ({ id }: { id: string }) => `Remove interface entry "${id}"`,
    // The row's overflow menu: its accessible name and the short item labels.
    entryActions: ({ id }: { id: string }) => `Actions for "${id}"`,
    menuMoveUp: 'Move up',
    menuMoveDown: 'Move down',
    menuRemove: 'Remove',
    moveUp: ({ id }: { id: string }) => `Move "${id}" up`,
    moveDown: ({ id }: { id: string }) => `Move "${id}" down`,
    metaDisclosure: 'Server metadata (read-only)',
    // A port's chat `turn`: deprecated since 2.11.0. With Playground settings
    // (a server from FlowDrop 2.7.0 on) it is read-only and the chat is set up
    // in the Playground settings tab. Without them, the Chat turn selector
    // (`turnLabel`, `turnNone`, `turnDescriptions`, `turnUnknown`,
    // `historyLimitLabel`, `historyLimitPlaceholder`) is still offered, until 3.0.
    turnDeprecated: ({ turn, limit }: { turn: string; limit?: number }) =>
      `Chat turn "${turn}"${limit !== undefined ? ` (${limit} messages)` : ''} is deprecated: the chat is set up in the Playground settings now.`,
    turnOpenPlayground: 'Open Playground settings',
    turnLabel: 'Chat turn',
    turnNone: 'None',
    turns: {
      message: 'User message',
      history: 'History',
      session_id: 'Session ID',
      message_id: 'Message ID',
      reply: 'Reply'
    },
    turnDescriptions: {
      message: "Receives the person's chat message",
      history: 'Receives recent user and assistant messages from the session',
      session_id: "Receives the session's ID",
      message_id: "Receives the ID of the person's message",
      reply: "Text the session saves as the assistant's answer"
    },
    turnUnknown: ({ value }: { value: string }) => `${value} (not known to this editor)`,
    turnTakenInline: ({ id }: { id: string }) =>
      `Input "${id}" already has this chat turn, so this one does not count.`,
    historyLimitLabel: 'Messages to include',
    historyLimitPlaceholder: ({ limit }: { limit: number }) => `${limit} (default)`,
    // The inline composer that opens from "Add input" / "Add output".
    composerTitleInput: 'New input',
    composerTitleOutput: 'New output',
    composerStep: ({ step, total }: { step: number; total: number }) => `Step ${step} of ${total}`,
    composerClose: 'Close without adding',
    composerQuestion: 'Bind it to an existing port?',
    composerBindYes: 'Yes, bind to a port',
    composerBindYesHint:
      'Pick an exposed port. The entry takes its id, name, type and description from it.',
    composerBindNo: 'No, add a custom entry',
    composerBindNoHint: 'Start with an empty entry. Bind it later, or leave it unbound.',
    composerSearchLabel: 'Search ports',
    composerSearchPlaceholder: `Search by ${step}, port or type…`,
    composerListLabelInput: 'Exposed input ports',
    composerListLabelOutput: 'Exposed output ports',
    composerGroupFree: 'Available',
    composerGroupTaken: 'Connected or already published',
    composerNoPorts: `No exposed ports to bind yet. Expose a port on ${a(step)} first.`,
    composerNoMatches: 'No ports match your search.',
    composerConnected: 'Connected',
    composerPublishedAs: ({ id }: { id: string }) => `Published as ${id}`,
    composerRequired: 'Required',
    composerBack: 'Back',
    composerCancel: 'Cancel'
  },

  // The workflow's Playground settings tab: its chat binding (`workflow.playground`).
  playgroundSettings: {
    notSetUpTitle: 'Not set up',
    notSetUp:
      'No chat until someone sets it up. The Playground shows a form built from the interface inputs. To chat with this workflow, pick the input the message goes to and the results that print as replies.',
    turnSource:
      'This workflow chats through "Chat turn" marks on its interface, which are deprecated. The fields below show what they set up. Move them here to keep the chat as it is; changing any field moves them too.',
    moveTurns: 'Move them here',
    leftoverTurns:
      'The interface still carries deprecated "Chat turn" marks. They are ignored while these settings are set.',
    removeTurns: 'Remove them',
    noInputs: 'The workflow interface has no inputs yet. Add one on the Interface tab first.',
    noInputsNoInterface: 'The workflow interface has no inputs to pick.',
    messageLabel: 'Message goes to',
    messageNone: 'Nothing (form only)',
    messageHint: 'The input that receives what the person types in the chat.',
    historyLabel: 'History goes to',
    historyLimitLabel: 'Messages',
    inputNone: 'Nothing',
    inputMissing: ({ id }: { id: string }) => `${id} (not on the interface)`,
    idsDisclosure: 'Session and message IDs',
    sessionIdLabel: 'Session ID goes to',
    messageIdLabel: 'Message ID goes to',
    repliesLabel: 'Print as replies',
    repliesNone: `No ${step} has an exposed output port yet.`,
    subWorkflowReplies: 'Also print what sub-workflows reply',
    halfSet:
      'Nothing will print. The run completes and the chat stays silent. Pick at least one reply.',
    savedWith: 'Set for this workflow and saved with it when you press Save.',
    historyLimitInvalid: 'A whole number, 1 or more.',
    /** Problems with the binding, by issue code (`playgroundChatIssues`). */
    issues: {
      inputMissing: ({ field, id }: { field: string; id: string }) =>
        `${field}: the input "${id}" is not on the workflow interface.`,
      inputDuplicate: ({ field, id, other }: { field: string; id: string; other: string }) =>
        `${field}: the input "${id}" is already picked under "${other}".`,
      replyNodeMissing: ({ reply }: { reply: string }) =>
        `The reply "${reply}" is on ${a(step)} that is no longer in the workflow.`,
      replyPortMissing: ({ reply }: { reply: string }) =>
        `The reply "${reply}" is on an output the ${step} no longer has.`
    }
  },

  // The notice after a save the backend accepted with warnings.
  saveWarnings: {
    title: 'Saved with warnings',
    // The link beside a warning that has a page resolving it; opens in a new tab.
    open: 'Open (new tab)'
  },

  // The confirm dialog the editor shows before a save that breaks or changes what uses the workflow.
  impact: {
    title: 'Before you save',
    breaks: 'This change breaks',
    changes: 'This change also does',
    info: 'Also good to know',
    // The severity as a word on each row, so it never rests on colour alone.
    severity: {
      breaks: 'Breaks',
      changes: 'Changes',
      info: 'Info'
    },
    failed: ({ message }: { message: string }) =>
      `The check of what uses this workflow failed: ${message}`,
    cancel: 'Cancel',
    save: 'Save anyway',
    // Shown when the only reason to ask is a rename: nothing breaks, so "anyway" would mislead.
    saveRenames: 'Save',
    // The save is refused while things use the workflow.
    refused: {
      title: "This change can't be saved",
      // `count` is the places the change breaks; none counted means no number.
      body: ({ count }: { count: number }) =>
        count === 0
          ? "This change can't be saved while other things use this workflow."
          : count === 1
            ? "This change can't be saved while 1 place uses it."
            : `This change can't be saved while ${count} places use it.`,
      keepEditing: 'Keep editing',
      // Throws away every unsaved edit and loads the saved version.
      discard: 'Discard my changes',
      discarding: 'Discarding\u2026',
      discardFailed: ({ message }: { message: string }) =>
        `Could not discard your changes: ${message}`,
      copy: 'Save as a copy',
      copying: 'Saving a copy\u2026',
      copyFailed: ({ message }: { message: string }) => `Could not save a copy: ${message}`,
      // Shown when the copy was saved and the editor stays where it is.
      copied: 'Saved a copy of this workflow.'
    },
    // Renamed inputs and outputs, and the opt-in to follow them.
    renames: {
      heading: 'Renames',
      title: ({ kind, from, to }: { kind: string; from: string; to: string }) =>
        `Renaming ${kind} ${from} \u2192 ${to}. Places that use it:`,
      input: 'input',
      output: 'output',
      noPlaces: 'Nothing uses it yet.',
      // After a place that is switched off.
      disabledPlace: 'switched off',
      follow: ({ count }: { count: number }) =>
        count === 1 ? 'Also update this 1 place' : `Also update these ${count} places`
    }
  },

  // The confirm dialog the WebMCP adapter shows before a browser agent's change runs.
  webmcp: {
    // The desktop bridge: a button beside the canvas zoom controls and its popover, for a
    // browser without WebMCP of its own. Offered only when the site turned the bridge on.
    bridge: {
      trigger: 'Desktop bridge',
      // Hover text of the button: the name and where the connection stands.
      triggerTitle: ({ status }: { status: string }) => `Desktop bridge: ${status}`,
      title: 'Desktop bridge',
      explainer: 'Lets an AI app on this computer see and edit this workflow.',
      status: {
        disconnected: 'Not connected',
        connecting: 'Connecting\u2026',
        connected: 'Connected',
        error: 'Connection failed'
      },
      tokenLabel: 'Connection token',
      tokenPlaceholder: 'Paste the token from the bridge',
      connect: 'Connect',
      disconnect: 'Disconnect',
      toolsOffered: ({ count }: { count: number }) =>
        count === 1 ? '1 tool offered' : `${count} tools offered`,
      toolsLabel: 'Tools offered to the connected app'
    },
    confirmTitle: ({ name }: { name: string }) => `A browser agent wants to change “${name}”`,
    confirmCount: ({ count }: { count: number }) =>
      `${count === 1 ? '1 change' : `${count} changes`} — applied together, undone together.`,
    reject: 'Reject',
    apply: 'Apply',
    saveLine: ({ name }: { name: string }) => `Save “${name}” to the server`,
    saveHint: 'Writes the workflow to the server. This cannot be undone from the editor.',
    runLine: ({ name }: { name: string }) => `Run “${name}” on the server`,
    runHint: 'Starts a run of the saved workflow. Unsaved changes are not part of it.',
    // One line per command that names a node or a wire. `name` and `lane` are quoted already, `kind` is a term.
    lineAdd: ({
      kind,
      name,
      lane,
      position
    }: {
      kind: string;
      name: string;
      lane?: string;
      position?: { x: number; y: number };
    }) =>
      `Add ${kind} ${name}${lane === undefined ? '' : ` to lane ${lane}`}${position ? ` at (${position.x}, ${position.y})` : ''}`,
    lineDelete: ({ kind, name }: { kind: string; name: string }) => `Delete ${kind} ${name}`,
    lineList: ({ what }: { what: string }) => `List ${what}`,
    lineListTypes: `List ${step} types`,
    lineEmptyLane: 'empty',
    lineDisconnectAll: ({ name }: { name: string }) => `Remove every ${wire} of ${name}`,
    /**
     * One clause per kind of change; joined into the batch summary. `what` is what is added or
     * deleted, counted by kind ("2 steps and 1 note"); `count` is all of it.
     */
    summaryAdds: ({ count, what }: { count: number; what?: string }) =>
      `adds ${what ?? `${count} ${count === 1 ? step : steps}`}`,
    summaryDeletes: ({ count, what }: { count: number; what?: string }) =>
      `deletes ${what ?? `${count} ${count === 1 ? step : steps}`}`,
    summaryConnects: ({ count }: { count: number }) =>
      `connects ${count} ${count === 1 ? wire : wires}`,
    summaryDisconnects: ({ count }: { count: number }) =>
      `removes ${count} ${count === 1 ? wire : wires}`,
    // Every wire of a step goes: how many is not counted.
    summaryDisconnectsAll: `removes ${wires}`,
    summaryConfigs: ({ count }: { count: number }) =>
      `sets ${count} config ${count === 1 ? 'key' : 'keys'}`,
    summaryOther: ({ count }: { count: number }) =>
      `${count} other ${count === 1 ? 'change' : 'changes'}`,
    /** `{count} changes — adds 2 steps, connects 1 wire. Applied together, undone together.` */
    batchSummary: ({ count, parts }: { count: number; parts: string }) =>
      `${count} changes — ${parts}. Applied together, undone together.`,
    rememberEdits:
      'Apply further edits from any agent on this page without asking, until this page is closed'
  },

  // Design-system primitives (components/primitives). Defaults only; every
  // primitive also accepts the visible text as a prop.
  statusPill: {
    running: 'Running',
    completed: 'Completed',
    waiting: 'Waiting for you',
    failed: 'Failed',
    skipped: 'Skipped'
  },

  // The offer to bring back unsaved changes found in browser storage.
  drafts: {
    // "Unsaved changes from 14:02 were found."
    found: ({ time }: { time: string }) => `Unsaved changes from ${time} were found.`,
    savedSince:
      'The workflow was saved after this draft. Restoring puts your draft over that version.',
    restore: 'Restore',
    discard: 'Discard',
    restoreLocked:
      'The editor is locked, so the draft was not restored. It is kept and offered again when the workflow next opens.'
  },

  composer: {
    placeholder: 'Type a message',
    send: 'Send',
    stop: 'Stop',
    attach: 'Attach'
  },

  notice: {
    dismiss: 'Dismiss'
  },

  lock: {
    title: 'This workflow is read-only',
    learnMore: 'Learn more',
    // A person's save (a host's own Save button, app.save()) while the editor is locked.
    saveRefused: 'The editor is locked, so nothing was saved.',
    // The host's payload says this user may not save (`can.save: false`), or a
    // person presses Save on a mount whose `mode` is not `'edit'`.
    saveForbidden: 'Saving this workflow is not permitted.'
  },

  field: {
    required: 'required',
    examples: 'Examples'
  },

  menu: {
    moreActions: 'More actions'
  },

  // The searchable rendering of the Select primitive (long or grouped lists).
  select: {
    searchPlaceholder: 'Search…',
    noMatches: 'No matches',
    // "3 of 42" — what the filter leaves, out of everything listed.
    count: ({ shown, total }: { shown: number; total: number }) => `${shown} of ${total}`,
    hintMove: 'move',
    hintChoose: 'choose',
    hintClose: 'close'
  },

  // Autosave could not save on its own.
  autoSave: {
    waiting:
      'Autosave is waiting: this change affects what uses the workflow. Press Save to review it.'
  },

  // The dialog that compares your workflow with the saved version.
  compare: {
    title: 'Your version and the saved version',
    onlyMine: 'Only in yours',
    onlyTheirs: 'Only in the saved version',
    changedInBoth: 'Different in the two versions',
    none: 'No differences in the workflow itself',
    keepMine: 'Keep mine',
    loadTheirs: 'Load saved version',
    cancel: 'Cancel',
    buses: `Drawn buses or the ${wires} on them`,
    swimlanes: `Drawn lanes or the ${steps} in them`,
    // `kind` is the term of what it is: a step, a note, a caption or an item.
    stepOnly: ({ label, kind = step }: { label: string; kind?: string }) =>
      `${capitalized(kind)} "${label}"`,
    stepSettings: ({ label, kind = step }: { label: string; kind?: string }) =>
      `${capitalized(kind)} "${label}": settings changed`,
    stepLabel: ({ label, kind = step }: { label: string; kind?: string }) =>
      `${capitalized(kind)} "${label}": name changed`,
    stepPosition: ({ label, kind = step }: { label: string; kind?: string }) =>
      `${capitalized(kind)} "${label}": moved`,
    wiresOnly: ({ n }: { n: number }) => (n === 1 ? `1 ${wire}` : `${n} ${wires}`),
    name: ({ mine, theirs }: { mine: string; theirs: string }) =>
      `Workflow name: "${mine}" and "${theirs}"`,
    description: 'Workflow description changed',
    interface: 'Workflow interface changed',
    chat: 'Chat settings changed'
  },

  // The toast shown when a save is refused because someone saved first. Its
  // Keep mine / Load saved version labels are the compare dialog's.
  saveConflict: {
    title: 'Someone saved this workflow after you opened it.',
    body: 'Your changes are not saved yet.',
    compare: 'Compare',
    noRevision: 'Could not read the saved version, so your changes were not sent.'
  }
});

export const defaultMessages = buildMessages(defaultTerms);
