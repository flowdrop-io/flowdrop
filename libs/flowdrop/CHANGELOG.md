# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.23.0] - 2027-01-01

**Upgrading (hosts).** Two things can need a change. (1) With `mode: 'locked'` or `'readonly'`, a person can no longer
edit the forms or save; use `mode: 'edit'` where they should, and give a Save of your own in `navbarActions`
`role: 'save'`. (2) A saved workflow no longer holds `style`, `class` and `markerEnd` on its edges; a host that draws
saved wires itself has to style them. Everything else works as before.

### Added

- **Test mode on a canvas that cannot be changed: `testWhenLocked`.** For people who may run a workflow but not edit it.
  With `testWhenLocked: true` and `mode: 'locked'` or `'readonly'` (mount option of `mountFlowDropApp`, prop of `App`),
  the Edit | Test switch and the Playground work, and the workflow store refuses every edit, including `runCommand` from
  host code. No lock banner is shown; pass a `lock` for one, with no actions when there is nothing to unlock. Default
  `false`: Test mode is not offered on such a canvas.
  On such a canvas, and under a `lock` with no actions, Test is the only mode: the editor is in it from the start,
  Edit is shown disabled with "You can test this workflow but not change it" (message
  `navigation.editorMode.editUnavailable`), and T, the Console's `mode edit` and `set_editor_mode` do not switch.
  `onEditorModeChange` reports what is on screen: a lock or a later `mode` that makes Test the only mode reports
  `'test'`, and ending that reports `'edit'`. It is not called when Test becomes the only mode because the workflow
  finished loading; `'edit'` is still reported when that ends. While Test is the only mode, a later change of the
  `editorMode` prop to `'test'` is not kept as a request: use `instance.editorMode.set('test')` to stay in Test after it
  ends.
- A backend that does not list runs can leave `endpoints.pipelines.list` empty: the Runs list is then not shown.
- **A `Segmented` option can be `disabled`.** Arrow keys, Home and End focus it without selecting it, so a screen reader
  reads its name and its `title`, which should say why.

### Changed

- **Behaviour change for hosts that use `mode: 'locked'` or `'readonly'`: the forms are read-only and Save is refused.**
  Until now such a mount stopped canvas editing only. Now a person also cannot change the config, interface, workflow
  settings or Playground settings forms, and cannot save: the Save button is disabled, and Ctrl/Cmd+S says "Saving this
  workflow is not permitted." (message `lock.saveForbidden`). A Save of your own in `navbarActions` is refused when it
  has `role: 'save'`: its `onclick` is not run. Without the role the library cannot tell that it is a Save and runs it
  as before, so add the role. `runCommand` and `app.save()` from host code work as before.
  **A host that wants the forms editable must mount with `mode: 'edit'`.**
- **A saved workflow no longer says how its wires are drawn.** `style`, `class` and `markerEnd` of an edge are not
  written by connecting, and are dropped from a workflow that has them, without marking it as changed; the next save is
  clean. The editor styles its wires when it draws them, so they look as before. **A host that draws saved wires itself**
  no longer finds these fields, and has to style the wires when it draws them (`EdgeStylingHelper` from
  `@flowdrop/flowdrop/editor`). `edge.data` is as before.

### Fixed

- **Opening a workflow read-only or locked no longer loses an unsaved browser draft.** With `mode: 'readonly'` or
  `'locked'`, the autosave tick deleted the draft that an earlier editing visit had left behind. Such a mount now leaves
  stored drafts alone, neither deleting nor writing them, and they are offered at the next editable visit. Turning off
  "Store Drafts in Browser" still deletes them.
- **Agents under a lock with no actions are no longer told to ask for an unlock.** There is nothing to unlock with. The
  `LOCKED` code is unchanged.

## [2.22.0] - 2026-12-27

**Upgrading (hosts).** Nothing has to change in code. The editor now says step, note, caption and wire where it said node
and connection. **Tests and scripts that find something by its text or accessible name need the new one:** "Delete
node" is "Delete step", "2 nodes · 1 connection" is "2 steps · 1 wire", the sidebar tab "Nodes" is "Library". Ids, CSS
classes, `data-testid`, events, commands and the API are as they were. A host whose Save is not the first navbar action should give it
`role: 'save'`. A host or skin that sets `--fd-font-sans` without a skin `font` should read the note on the text font under
Fixed.

### Added

- **A navbar action can say that it is Save: `NavbarAction.role: 'save'`.** Ctrl/Cmd+S, the unsaved-changes mark and the
  main button of the narrow navbar follow it, wherever it stands in `navbarActions`. Without one, the first action is
  taken for Save, as before. (flowdrop_ui #3617762)
- **`messages` is an option of every mount function:** `mountFlowDropApp`, `mountWorkflowEditor` and the playground mounts.
  A plain object works, also from JSON such as `drupalSettings`; a text that takes parameters is a function, and
  a plain string in its place shows without them. An entry of the wrong shape is left out with a warning in the console. The approval dialog of an agent's changes uses the editor's texts too, unless `webmcp.messages` is given.
  (flowdrop_ui #3617752)
- **A host can rename the things on the canvas in one place: `messages.terms`.** Singular and plural of step, note,
  caption, item and wire. `{ terms: { step: { one: 'stage', many: 'stages' } } }` changes the English texts of the editor
  that name a step; a text the host replaces itself stays as written. For another language, replace the texts as before; the
  terms are then used where things are counted ("2 steps and 1 note", see `messages.counted`). (flowdrop_ui #3617752)
- **A backend can say that a node type does not run: `executable: false`.** Its nodes are then called items, not steps,
  and are not dimmed in Test mode for not having run. Without the field, notes and captions do not run and every other
  type does. `nodeKind()`, `nodeKindOf()` and `countNodeKinds()` in `@flowdrop/flowdrop/core` tell what a node is.
- **A backend can hide a node type and put a word on it.** `palette: { hidden: true }` leaves the type out of the
  sidebar, the swap picker, console suggestions and the `list_types` and `search_types` tools. `marker`, with a `label`
  and optionally a `tone` and a `message`, shows a word such as "Deprecated" or "Beta" wherever the type is listed and in
  the panel of its nodes, and gives it to agents. The two are independent, and the library attaches no meaning to the
  word. Nodes in a workflow keep working. `tags` stay search keywords. (#82)
- **A host can keep a node's config panel closed: `onBeforeConfigOpen(node)`.** Return `false` and the panel stays
  closed, whether the gear, a double-click, the keyboard, the canvas menu, a click in Test mode or an agent asked for it.
  It must answer at once; a promise is not waited for. A node the person clicked is still selected, and the agent is told. (#57)
- **`configEdit.hidePanel` for a node type that has no config panel:** its nodes have no gear and no Configure entry, and
  the panel does not open for them. (#57)
- **A host can switch the workflow interface off: `features.workflowInterface: false`.** For a backend that has none:
  no Interface tab in the workflow settings (and no tab bar when General is the only tab), no interface tags on the
  canvas, no publish entries on ports, no `interface_*` agent tools, and `interface` commands are refused. The
  workflow's `interface` data is kept and saved unchanged. `mountWorkflowEditor` takes the switch too. On by default.
  (#56)
- **The icons the library uses ship with it,** so they also show where the Iconify API cannot be reached. A host can add
  its own icons with `registerIcons()` (collections in Iconify's JSON format) and switch fetching off with
  `setIconFetching(false)`; both apply to the whole page. A collection that Iconify refuses is named in the
  browser's console. Fetching stays on for other icons unless switched off. A page that uses only components of
  `@flowdrop/flowdrop/ui` gets just the few icons these draw themselves; other names it gives them are fetched, or
  registered, as before.
  (flowdrop_ui #3617761)
- **A registered icon with the name of one of the library's replaces it wherever the host or backend names the icon:**
  node types, categories, message tags, the host's own navbar actions, breadcrumbs, external edit links and pipeline
  views, whichever loads first. FlowDrop's own controls keep their icons, so a check mark cannot become something else.
  (flowdrop_ui #3617761)
- **An icon that is not available shows a placeholder,** a dashed tile with a dot, where it was blank. With
  `setLogLevel('warn')` the browser's console names the icon. (flowdrop_ui #3617761)

- **The approval dialog of an agent's changes says the names on the canvas:** `Delete step "Fetch"` instead of
  `Delete node http.1`, with the id behind it where two steps have the same name. The assistant's transcript says the same.
  `approvalText()` in `@flowdrop/flowdrop/webmcp` gives these lines; `describeCommand()` is unchanged. A host that has its
  own `gate` gets them as `lines` and `hint` of the request. (flowdrop_ui #3617752)
- **Wires have names for a screen reader:** "Wire from Fetch to Summarize" instead of "Edge from http.1 to llm.1".
  (flowdrop_ui #3617752)

### Changed

- **The editor says step, note, caption and wire to people.** A node that can run is a step, an edge is a wire, and a note is
  called a note: "Tidy note", "Delete 2 steps and 1 note". This holds for every panel, menu, dialog and accessible name.
  Data, API, tools for agents and the console keep node and edge; the console's `help` says so. (flowdrop_ui #3617752)
- **Notes and captions are not counted as steps** beside the zoom buttons and in the workflow settings.
- **Texts that were fixed can be replaced through `messages`:** the library, the swap view, logs, the settings dialog, the
  question before a delete, and the problems of the workflow interface, a repair and a swap. New branches: `terms`, `library`, `details`, `swap`,
  `logs`, `settingsPanel`, `canvas`. A text that already had a key keeps it. (flowdrop_ui #3617752)
- **A node type with `can.add: false` is not offered any more,** its nodes have no Duplicate entry, and `add_node`,
  `swap_node` and `duplicate_node` answer `FORBIDDEN`. Before, the sidebar listed it and the server refused the save.
- **An `onUIAction` handler that returns `false` says that it refused,** and the `config` command then answers
  `FORBIDDEN`. Any other answer means done, as before. (#57)
- **The runs list and the launch answer are read in the shape of the FlowDrop specification too.** `data` may be the
  array of runs (API-5, API-12) and a launch may answer `execution_id` (API-10). The shapes before, `data.pipelines`
  and `pipelineId`, are read as before. A run is said to wait for a queue worker only when the server sends `queued`.
  (#81)
- **The OpenAPI file describes both shapes** of the runs list and of the launch answer, the older one marked as such,
  and refused launch and turn inputs as 422 next to the older 400. It adds the launch's `Idempotency-Key` header
  (API-11) and `error_code` on a refusal. (#81)

### Fixed

- **The settings and the run dialog stay open when they are opened again right after closing.** The browser reports a close
  a moment later, and that report closed the dialog that had just been opened.
- **The editor has one text font, in every theme.** Dialogs, panel titles, tabs, menus and form fields named a font of
  their own, so with a theme that names none (Classic, Minimal, Drafter) they differed from the rest of the editor. A
  component now names no text font: the theme does, or the page around the editor, and dialogs have the font of the
  editor they were opened from. Components used without an editor look as before. A host that set `--fd-font-sans`
  on `:root`, or a skin that set `font-sans` in its `tokens`, changed only those parts of the editor and no longer does: set
  `font-family` on the element around the editor, or `font` in the skin, and the whole editor has it.
- **On a page that sets no font, the editor has a sans-serif in every theme,** where Classic, Minimal and Drafter showed
  the browser's serif. It is Inter if the page loads it, else the closest font of the system: San Francisco, Segoe UI,
  Roboto or Noto Sans. Graphite falls back to the same list. A font the page does set is kept.
- **The default icons for "transform" and "logic" were blank:** `mdi:transform` and `mdi:git-branch` do not exist. They
  are now `mdi:swap-horizontal` and `mdi:source-branch`. (flowdrop_ui #3617761)
- **The code, template and markdown editors no longer show a line across the text while they have the focus.** The frame
  shows the focus. (#80)
- **A menu is no longer cut off by the list or panel it is in,** such as the menu of the last row of an array field. Menus
  and searchable selects are drawn above everything, also in a `<dialog>`, and open upwards when there is no room
  below. (#84)
- **The Runs menu and the console `runs` command use the server's `pagination.has_more`** when it sends one. A full last
  page no longer offers more runs. (#81)
- **A launch refused for its inputs with 422 is not reported as a workflow with errors.** A 422 with the code
  `INVALID_INPUTS` reads like the 400 for refused inputs and shows the server's message. (#81)

## [2.21.1] - 2026-12-27

### Fixed

- **Saving a new workflow twice no longer creates it twice.** The editor did not take the id the server gave on the
  first save. Undo does not take the id away again.
- **A new workflow whose first save got no answer is not created again.** The editor sends the same `id` with every
  attempt. When the server refuses it as taken (409, `WORKFLOW_ID_CONFLICT`), the workflow is updated instead. A
  request that creates a workflow is no longer repeated by itself after a server or network error.
- **Edits made while a new workflow is saved for the first time are kept,** and stay marked as unsaved. They were
  overwritten with what had been sent.
- **A save leaves a workflow alone that was loaded while it ran.** That workflow could get the revision of the saved one,
  count as saved or be overwritten, and a save asked for it could be answered by the old one.
- **The choices after a conflict only act on the workflow they are about.** "Keep mine" and "Load saved version" went to
  whichever workflow was open. The question now goes away with its workflow.
- **Save, undo, save no longer reports a conflict with your own save.** Undo put the old revision back.
- **The draft of a new workflow moves to its own key after the Save button too,** not only after `app.save()`, so it is
  offered when that workflow opens again. Edits made during a save keep their draft.

### Changed

- The first save of a new workflow is no undo step any more and does not call `onWorkflowChange`. `onAfterSave` gives
  the saved workflow with its id, as before.
- `WorkflowStore.acknowledgeServer` also takes `id` and `metadata`.

**Backends** that create a workflow under the `id` they are sent, and refuse one that exists with
`WORKFLOW_ID_CONFLICT`, are safe against a repeated first save. One that picks its own ids still cannot tell a second
attempt from a second workflow when its answer is lost.

## [2.21.0] - 2026-12-26

**Upgrading (hosts).** Nothing has to change. What you will notice:

- An editable canvas has a toolbox on its left edge (Move view, Select area, Bus, Lanes) and an Auto layout
  button. `showToolbox: false` hides the toolbox.
- The Assistant and WebMCP offer eight more tools: `bus_create`, `bus_put`, `bus_take_off`, `bus_plug`,
  `bus_rename`, `bus_delete`, `set_lanes` and `move_to_lane`.
- A backend that stores only the workflow members it knows must also keep `metadata.buses` and
  `metadata.swimlanes`, or the drawings are gone after a reload. Nodes and edges are not affected. Ids contain no
  dots and lists are lists, so Drupal configuration storage takes the data as it is.
- `onWorkflowChange` reports a change of a drawing as `metadata`, or as `node_move` when nodes moved with it.
- A host that replaces the nodes and the edges of a workflow does so in one call (`batchUpdate`). Emptying one
  first also empties the lanes and buses.
- `app.save()` now calls `onAfterSave`, `onSaveError` and `onApiError`, as documented, and shows no toast with
  `features.showToasts: false`. Remove what you do yourself after it for lack of these calls, or it runs twice.
- The Assistant sends the buses and lanes of a workflow that has them (`buses`, `lanes`, and `bus` and `line` on
  its edges). A chat backend that refuses members it does not know must allow these.
- The JavaScript is about 12% larger (gzip), without a new dependency.
- `layout auto` and Tidy up give other results than in 2.20.0; see Changed.

### Added

- **Drawn bus.** A path on the canvas that carries many wires. Drop an output on it to start a line, drop an input
  on it to take a line, or plug it into a node with dynamic inputs to give the node one input per line. It is a
  drawing, saved in `metadata.buses`: the workflow holds only ordinary edges, so nothing changes for an engine
  that runs it. Deleting a bus, unplugging a node or taking a line off keeps the connections, as plain wires.
  - Wires that are there already go on with "Put on bus". A button beside the zoom controls shows the plain wires.
  - In the Console: `bus list`, `create`, `put`, `take`, `plug`, `rename` and `delete`.
  - `NodeExtensions.bus.config` holds config values a node type wants set when a bus is first plugged into it.
- **Drawn lanes (swimlanes).** Rows on the canvas that hold nodes, to show who or what a part of a workflow belongs
  to. One lane without a name is a box around a group. They are a drawing too, saved in `metadata.swimlanes`: they
  assign, order and approve nothing. Lanes grow with their nodes, a bus inside them moves along, and Tidy up and
  Auto layout keep every node in its lane.
  - In the Console: `lanes`, `lanes set`, `put`, `take`, `rename`, `remove` and `tidy`. `add_node` takes a `lane`.
- Both can be drawn and changed with the keyboard alone, are one undo step per action, are kept in drafts and are
  compared after a save conflict. `clear --all` removes them too. Export to Agent Spec leaves them out, without a warning.
- **Following a line.** Pointing at a wire lights every wire that leaves the same output, on every bus that
  carries it, and fades the rest. A selected wire keeps its line until Esc. Also read only and in Test mode.
- **Save warnings.** A backend may accept a save and still report `data.warnings` (`code`, `message`, optional
  `locator` and `url`). The editor lists them in a notice that stays until closed, and hands them to `onAfterSave`
  as a second argument (`{ warnings }`), to `onSavedAsCopy` as `copy.warnings`, and to the `onWarnings` option of
  `globalSaveWorkflow`. The `save` tool answers with them in `data.warnings`. After "Save as a copy" without
  `onSavedAsCopy` they are shown once the copy has loaded.
- **Auto layout button** beside Tidy up. One undo step, then the view fits the result.
- **Tidy up a selection.** With two or more nodes selected, the broom, Shift+S and Shift+Alt+T arrange those as a
  group and leave the others where they are. Console: `layout beautify only <nodeId> ...`; tools:
  `beautify_layout` with `nodeIds`.
- **Types:** `SaveWarning`, `SaveResult`, `WorkflowBus`, `WorkflowBusLine`, `WorkflowBusPlug`, `WorkflowBusPin`, `BusPoint`, `WorkflowSwimlanes`
  and `WorkflowLane`, also in the JSON schema and the OpenAPI description.
- **Workflow store methods.** Buses: `addBus`, `reshapeBus`, `renameBus`, `removeBus`, `addBusLine`, `takeBusLine`,
  `removeBusLine`, `plugBus`, `unplugBus`, `leaveOutBusLines`, `putWiresOnBus` and `takeWiresOffBus`. Lanes:
  `addSwimlanes`, `addLane`, `removeLane`, `removeSwimlanes`, `renameSwimlanes`, `renameLane`, `reorderLane`,
  `moveSwimlanes`, `resizeLane`, `resizeSwimlanes`, `putInLane` and `takeOutOfLanes`.
- The details of a toast can hold a link: `{ text, link: { label, href } }`.

### Changed

- **`layout auto` ends with a Tidy up,** still one undo step, up to 120 nodes and from left to right. It draws
  every bus anew around the nodes, puts nodes without wires in rows under the flow, and lays separate flows out
  one by one. Ports are reordered where that cuts crossings.
- **`layout auto` takes longer than in 2.20.0,** because of the above: well under a second for most workflows, a few
  seconds for one with 100 nodes and very many wires. It took milliseconds before. A host that runs it on every
  load should not do so for large workflows.
- **Tidy up is faster in large or tangled workflows.** Both stop improving after a fixed amount of work, so the
  same workflow always gets the same layout, and in a very tangled one a second Tidy up may still find something
  to do.
- **Tidy up and `layout auto` count how far a wire runs,** so a node is no longer sent a page down to straighten one
  wire. Tidy up leaves nodes without wires where they are.
- Graphite's plain data wires are one step darker in light mode, for 3:1 contrast on the canvas.

### Fixed

- **The arrow keys on selected nodes are an edit now:** the move is saved, marked as unsaved and can be undone. It
  only changed the canvas before. They move no node in Test mode, together with Ctrl, Cmd or Alt, or from a
  control in a node that uses them itself, such as a slider, a list or tabs. For other controls, the class `nokey`
  on an element keeps its keys.
- **Backspace no longer deletes wires that do not look selected.** A selected wire could stay selected unseen.
- `layout auto` puts every node that only feeds others on the left. It started from one of them and moved the
  others past the last column, so their wires ran backwards.
- **`app.save()` calls `onAfterSave`, `onSaveError` and `onApiError`.** Only the Save button did. `onBeforeSave`
  stays with the Save button, so a host may hold a save back there and write it with `app.save()` later.
- **A save that was written no longer fails when the host's `onAfterSave` throws.** The error is logged.
- `WorkflowAdapter.cloneWorkflow` connects the wires of the copy to the ports of its own nodes. They named the
  ports of the original.
- **The save and export helpers keep workflow metadata.** `WorkflowOperationsHelper.saveWorkflow` and
  `exportWorkflow`, `WorkflowAdapter.importWorkflow` and the in-memory `updateWorkflow` of the storage service
  dropped every member but the schema version and the two dates. `updateWorkflow` takes a given `metadata` as the
  whole of it, so a removed member stays removed; `author` and `tags` are kept when left out.
- **A node with wired dynamic inputs or outputs can be swapped from the canvas.** Confirming the swap did
  nothing. The panel now lists the connections that cannot be kept, and says why when a swap is refused.
- **Swapping from the canvas keeps what follows a port without a wire,** such as an interface binding, as
  swapping from the Console does.
- A node drag that the canvas gives up (a second finger, an undo that removes the dragged node) leaves the
  nodes where they are saved.
- In high contrast mode nodes have a visible edge.

## [2.20.0] - 2026-12-15

### Added

- **`ActionLink` primitive** (`@flowdrop/flowdrop/ui`): an action that is a `<button>` when it has an
  `onclick` and a link otherwise, with the same look either way. The navbar's actions use it.

### Fixed

- **Double-clicking a node opens its config again on a canvas that cannot be edited.** It zoomed the canvas
  instead. This happened with `mode="readonly"` or `mode="locked"` and with a lock on the instance (2.18.0):
  the canvas took the double-click for its own zoom and the node never saw it. Double-click zoom is now off
  while the canvas cannot be edited; the zoom buttons and the scroll wheel still zoom.
- **Wires are easy to click again.** The editor's wire styles set a 2px stroke on xyflow's invisible 20px hit
  path too, so clicking a wire, opening its menu or dropping onto it needed pixel-perfect aim. The hit path
  keeps its width now. (#85)
- **`canvasPanTo` keeps the current zoom.** Panning to a point (for example the console's `canvas pan`)
  zoomed to the maximum, because no zoom was passed on. A pan sent while a zoom is still animating now ends
  at the zoom that was asked for instead of cutting it short, within the canvas's zoom limits. A pan sent
  during a fit or focus waits for it to land; a later fit, focus, reset or pan replaces it. (#86)
- **Fit, focus, zoom, pan and reset respect reduced motion.** They animated for 300ms even when the person
  prefers reduced motion; now they are instant then. Tidy up no longer throws where `matchMedia` returns
  nothing, as in some embedded browsers and test setups. (#89)
- **Undo back to the saved state clears the unsaved marker.** A history restore counted as an edit, so undoing
  (or redoing) back to what was saved still showed unsaved changes. A restore that lands on the saved content
  is clean again; `updatedAt`, `versionId`, `updateNumber`, `revision` and `can` are not compared. (#88)
- **"Use default" in the node swap panel takes effect.** The swap kept the old value of every shared config
  key whatever the panel said. A flat key marked "Use default" now takes the new node type's default (its
  provided config, then the schema default). Complex values (objects, arrays) are kept as they are, and the
  panel now says "Kept as is" for them instead of "Complex value — will use default", which never happened.
  `performSwap` and `executeSwap` now apply a `reset` from `configOverrides` or from a swap strategy too,
  complex values included, where before the old value was kept. The panel says again that dynamic inputs,
  outputs and branches are not carried over, now only when the old node has some. (#87)

### Changed

- **Navbar actions have an accessible name at every width, and actions that act are buttons.** At narrow
  widths the labels are hidden, which left icon-only actions such as Save without a name. Every action now
  has an `aria-label` that starts with its visible label and adds "Unsaved changes" while the marker shows.
  An action with an `onclick` (such as Save) is now a `<button type="button">` instead of an `<a>`, so Enter
  and Space work as on any button; after the handler it still goes to its `href` unless the handler calls
  `preventDefault()` (`''` and `'#'` go nowhere). Actions without an `onclick` stay links. The API is
  unchanged. A disabled action with an `onclick` (Save on a locked workflow) is dimmed and shows a not-allowed
  cursor, as disabled links already were. (#90)

  **Upgrading:** tests and host scripts that find Save as a link, such as
  `getByRole('link', { name: 'Save' })` or `a.flowdrop-navbar__primary-action`, need
  `getByRole('button', { name: /Save/ })` or `.flowdrop-navbar__primary-action`. A middle-click or
  Cmd/Ctrl-click on such an action no longer opens its `href` in a new tab.

### Removed

- **The lock button in the canvas's corner control.** It was xyflow's interactivity toggle, easy to press by
  mistake, and it set nodes undraggable behind the editor's back, so the same double-click zoomed. To make a
  canvas read-only, use `mode` or a lock on the instance.

### Deprecated

- **`PlaygroundConfig.isTerminalStatus`, `defaultIsTerminalStatus` and `DEFAULT_TERMINAL_STATUSES`.** They have
  had no effect for a while (2.19.1 said so in their docs): a session counts as executing exactly while its
  status is `running`. They now carry `@deprecated`, so editors flag them. They stay exported and accepted, so
  nothing breaks; leave them out of new code. (#50)

## [2.19.1] - 2026-11-21

### Fixed

- **Workflow metadata keeps the keys a host adds.** Store updates such as a node config edit or a rename
  rebuilt the metadata from a fixed list of keys. The next save then dropped keys the editor does not know,
  such as `orchestrator_settings` from the Drupal module. The legacy `version` key is still dropped. (#70)
- **`WorkflowInterfaceEntry.turn` docs** pointed at `isKnownTurn`, which `@flowdrop/flowdrop/core` does not
  export (#48). They now name the exported `WORKFLOW_INTERFACE_INPUT_TURNS` and
  `WORKFLOW_INTERFACE_OUTPUT_TURNS`.
- **`DEFAULT_STOP_POLLING_STATUSES` docs** say how to stop polling a session the server leaves `completed` or
  `failed`: pass `shouldStopPolling` (the editor's `playground` mount option, since 2.13.0). The default
  still stops on `idle` only, because some servers write messages after a session turns `failed` (#46).
- **`PlaygroundConfig.isTerminalStatus`, `defaultIsTerminalStatus` and `DEFAULT_TERMINAL_STATUSES` docs** say
  they have no effect (#50). Nothing reads them: the editor and the Playground treat a session as executing
  exactly while its status is `running`. Leave the option out of your config.

## [2.19.0] - 2026-11-21

> **Breaking (types only).** A config property's `type` is now optional and may be an array (`BaseProperty.type`, `ConfigProperty['type']`, `FieldSchema.type`). A host with its own field matchers or code that reads `schema.type` as one string may no longer compile or match (`FieldSchema.type` still accepts a host's own type word, such as `'color'`). See the first entry under Changed. Nothing changes at runtime for a schema whose `type` is one word.

> **Check when upgrading.** These changes can make a working 2.18 setup behave differently:
>
> - **Endpoint headers win over the provider's.** Headers set in `config.headers[<endpoint>]` now override the `AuthProvider`'s. If you put a static `Authorization` there and also use a refreshing provider, remove the static one, or the stale token is sent after a refresh.
> - **Backend-supplied URLs on another origin go without the provider's headers.** Autocomplete, API-variable, dynamic-schema and save-as-a-copy URLs get them only on the page's origin or under the API base. Put the headers such an endpoint needs on the endpoint itself.
> - **No redirects while the provider's headers are sent.** When the `AuthProvider` adds headers to a request, an API path that answers with a redirect (also `/path` to `/path/`) now fails. Serve the API paths directly. Without a provider, or with one that adds no headers, redirects are followed as before.
> - **Node-status requests send `Content-Type: application/json`.** A backend on another origin sees a CORS preflight for them; allow it.
> - **Optional defaults are no longer written into a saved config.** A backend that reads defaults from the stored config must resolve them from the schema.
> - **More fields open the JSON editor.** A field with no type, several non-null type words or an unknown type word is edited as JSON; a text value stored by 2.18's text box shows quoted (`"5"`) and stays a string when edited. With the light `@flowdrop/flowdrop/form` entry, register the code editor (`registerCodeEditorField`), or such fields show the "editor not registered" notice.
> - **A host's own `CommandDispatch`** must apply the new `batchUpdate` keys (`name`, `description`, `metadata`, `config`, `interface`, `playground`), or the new interface, workflow and Playground commands report changes it did not make.

### Added

- `MenuItem` takes `danger: true` for a destructive item such as Delete (#62): label and icon in `--fd-error`, with an error-tinted wash (`--fd-error-muted`) on hover and focus. Behaviour and ARIA are unchanged. The editor's own Delete row (array fields), Remove (interface entry) and Remove from interface (Ports tab) items use it, as the canvas context menu already does.
- A config property's `type` can be a type word, an array of type words with `null` (for example `['string', 'null']`), or absent (#73). `BaseProperty.type` and `FieldSchema.type` accept all three, and `BaseProperty` and `FieldSchema` gain `when_missing?: 'fail' | 'skip'`; `BaseProperty` also gains `'x-data-type'?: string`. A field is edited by its one type word that is not `null`, so a nullable integer is a number field, not text. A field with no usable type (absent or an empty array), with more than one non-null type word (`['boolean', 'string']`, `['array', 'object']`) or with a type word no editor exists for (`mixed`, `json`, an unknown word) is edited as JSON, since it accepts more than one kind of value and a switch or text box would change the stored value's type. A field whose type is only `null` shows "Not set" with the null toggle until the toggle stores `null`; saving without choosing leaves the key absent. `format: json` still opens the code editor whatever the type. The deprecated `float` is edited as a number.
- Fields that allow `null` have a "null" toggle on the label row (#73): `null` must pass both the field's `type` and its `enum`, and one of them names `null`, the same rule the backend applies when it checks the value. A field with neither a `type` nor an `enum` takes any JSON value in its editor and has no toggle. On stores `null` and shows the field as a muted "null"; off puts back the value the form remembered from right before, or leaves the key absent if there was none (a required key then gets its default). The form, not the field, remembers that value, and forgets it once the config's value changes from outside the form (the Console, WebMCP, the AI Assistant). A config that already holds `null` loads with the toggle on. In live commit mode each toggle is its own undo step. The toggle's accessible name includes the field's label.
- A field with `when_missing: skip` shows the hint "Skipped when not set" (#73); the backend sends the flag only on required parameters, which are not always in the config schema's `required` list, so the hint does not check it. A missing value is what is skipped; a stored `""` is a value and is not. The new strings are `form.field.nullToggle`, `nullToggleLabel` (a function of `{ label }`), `nullToggleTitle`, `nullValue`, `skippedWhenNotSet`, `notSet` and `defaultOption` (a function of `{ value }`). The hint is part of the input's `aria-describedby`.
- OpenAPI `ConfigProperty` (#74): `type` can be a type word or an array of type words (`null` included) and is optional; new `x-data-type` (a lane name that overrides the lane derived from `type`) and `when_missing` (`fail` or `skip`, default `fail`). `bundled.yaml` and `workflow.schema.json` are regenerated.
- Autocomplete takes an optional `valueParam` (#51). When it is set and the field holds a value with no known label, the field sends `GET url?{valueParam}=<value>` (one request per value with `multiple`, at most four at a time) and shows the label of the response entry whose value matches. Labels are kept per editor instance for five minutes, so a field that is shown again does not ask again, and every label in a response is kept, not only the one asked for. A lookup that failed is tried again when the field's value changes or the field is shown again. An empty response or an unknown value leaves the raw value shown. The request uses the same URL resolution and `AuthProvider` rules as the suggestions request, and the parameter is added before any `#fragment`. Without `valueParam`, nothing changes.
- Console commands for the editor actions that had none, so everything a button can do can also be typed (`help` lists them). They are part of the command language, so the AI Assistant and `runCommand` take them too. Each change is one undo step, a command that would change nothing makes none, and every change is refused with `LOCKED` while the editor is locked. Commands that change the workflow pass through the AI Assistant's and WebMCP's approval gate; reads do not.
  - **Workflow interface:** `interface [list]`; `interface expose [input|output] <nodeId>:<port> [as <id>]` (the port's side picks the side; an input port with an incoming edge is refused, as in the UI); `interface add <input|output> <id> [<dataType>]` (an unbound entry); `interface remove`; `interface rename <side> <id> to <newId>`; `interface bind <side> <id> to <nodeId>:<port>`; `interface unbind`; `interface set <side> <id>:<name|description|dataType|required|default|examples> <value>`; `interface pull` (copies the bound port's fields); and `interface move <side> <id> to <position>`. An id is one word. `interface set` needs a value: `none` or `""` clears an optional field, and a missing value never clears. A rename or removal moves the Playground chat binding with it, as the Interface tab does. A binding whose type differs from the entry's declared type is accepted with a warning.
  - **Port visibility:** `ports <nodeId>` lists each port, whether it is shown and why it cannot be hidden. `ports hide|show <nodeId>` hides the unconnected ports or shows the hidden ones, as the node menu does; `ports hide|show [input|output] <nodeId>:<port>` acts on one port and refuses to hide a locked, connected or published port, with the reason; `ports move … to <position>` reorders.
  - **Nodes and settings:** `duplicate <nodeId>` (as the node menu's Duplicate); `workflow` and `workflow name <text>`, `workflow description <text>|none` (a bare `workflow description` only shows it) and `workflow format <id>`, which offers only the formats the host allows through `workflowFormats`; and `playground` / `playground chat …` for the Playground chat binding (`message`, `session_id`, `message_id`, `history … [limit <n>]`, `limit`, `reply add|remove <nodeId>:<port>`, `sub_replies on|off`, `off`, `move_turns`). A reply can be added only on a port the Playground settings offer, and a reply left on a deleted node can be removed. Host-defined workflow settings stay in the Workflow Settings panel.
  - **WebMCP:** `inspect` (`what`: `interface`, `ports`, `workflow` or `playground`) for the reads, and `interface_expose`, `interface_add`, `interface_remove`, `interface_rename`, `interface_bind`, `interface_unbind`, `interface_set`, `ports_exposure`, `duplicate_node`, `workflow_set`, `playground_bind`, `playground_unbind` and `playground_reply`. An argument that unbinds or clears is always explicit; leaving an argument out never does. `interface pull`, `interface move`, `ports move`, `sub_replies` and `move_turns` are Console-only.
- Console-only commands for actions that need the backend or the editor around the canvas: `mode [edit|test]` (fails with the reason when Test is not available, for example before the first save), `runs [list]`, `runs open|rerun|cancel <id>`, `runs dismiss [id]`, `save`, `export`, and `session list | select <id> | reset | delete <id>`. A non-numeric id may be shortened to a unique prefix for `runs open` and `session select`; `runs rerun`, `runs cancel` and `session delete` and any numeric id need the full id. `save` refuses what the navbar's Save refuses (a locked editor, a workflow the user may not save), `export` reports a failed export, `session reset` is refused on a backend without a reset endpoint, and lines typed while one is still running wait their turn, so output stays in order. `help` lists every command in one place (`help runs open`, `help session list`). There is no `import` command, since it needs a file. These commands answer `CONSOLE_REFUSED` or `CONSOLE_FAILED` (new `CommandErrorCode` values). `runCommand` and the AI Assistant refuse them, naming the WebMCP tool that does the same where there is one; `runCommand` answers `CONSOLE_REFUSED`, and `SESSION_REFUSED` for a `session` line as before.
- `CommandConsole` (in `@flowdrop/flowdrop/editor`) takes an optional `editorHost` prop (type `ConsoleHost`, exported from the same entry) with the `save` and `export` the Console's `save` and `export` commands call, as `App` passes its navbar's Save and Export. Without it those two commands answer `CONSOLE_REFUSED`.
- WebMCP tools `get_editor_mode` and `set_editor_mode`: the mode in effect, whether Test is available and why not, and a switch that fails with `UNAVAILABLE` and the reason. Switching changes the view, not the workflow, so it does not ask for approval. They are on by default; `createToolRuntime({ editorModeTools: false })` leaves them out, as the in-editor AI Assistant does (Test mode hides the Assistant). `fd.editorMode` gains the read-only `testBlocker` and `effective`, which `App` keeps current.
- **`renderMarkdown()` in `@flowdrop/flowdrop/display`.** Turns Markdown into HTML for pages that place it
  with `innerHTML` outside a Svelte component, with the same `marked` and `sanitizeHtml()` the message
  views use. HTML in the source is shown as text, links and images keep http(s), root-relative and
  fragment targets without control characters (relative paths, `//host` and other schemes such as
  `mailto:` show their label as text), and links carry `rel="noopener noreferrer"` and keep their title.
  Character references in targets and titles are decoded once. Alt text shows as plain text, and an
  image inside a link shows it within that link; an image without alt text, or a link without a label,
  shows its target as the label when the target is kept. `headingOffset` moves headings down for pages
  that already own the upper levels; it is capped at 5, and anything that does not convert to a finite
  number counts as 0.
- **`allowedLinkTarget()` in `@flowdrop/flowdrop/display`.** The link rule of `renderMarkdown()` on its own,
  for host pages that build their own links: the trimmed target when it is http(s), root-relative or a
  fragment and holds no control character (the browser drops tab, CR and LF inside a URL), otherwise `null`.

  Both first shipped in 2.15.3.

### Changed

- TypeScript: `BaseProperty.type`, `ConfigProperty['type']` and `FieldSchema.type` are now optional and may be an array (`PropertyTypeWord | PropertyTypeWord[]`, #73), where they were a single required type word. Code that reads `schema.type` as one string no longer compiles or no longer matches. Read it with the new `editorTypeWord(schema.type)`, which gives the one type word a field is edited as (the new exported type `EditableTypeWord`), or `undefined` when the form edits it as JSON (absent, empty, `null`-only, several non-null words, or a word no editor exists for). `firstNonNullType(schema.type)` gives the first word that is not `null`. A matcher written as `schema.type === 'string'` does not match `['string', 'null']`; use `editorTypeWord(schema.type) === 'string'`. These helpers, `typeAdmitsNull`, `schemaAdmitsNull`, `EditableTypeWord` and `PropertyTypeWord` are exported from both `@flowdrop/flowdrop/core` and `@flowdrop/flowdrop/form`. `typeAdmitsNull(type)` and `schemaAdmitsNull(schema)` tell whether `null` is a valid value. The `mixed` and `float` members of `PropertyTypeWord` are deprecated: they are lane names, not JSON Schema types, so use `x-data-type` for a lane and `number` for a float.
- `ConfigForm` no longer writes the default of an optional field into the node config when a config is edited (#72); it writes defaults only for required keys. An optional key nobody set stays absent, and its default applies when the node runs. The field is empty and shows the default as placeholder text (a select offers "Default (…)", a switch or a range shows the default); array, autocomplete and code fields show no default. Before, every untouched field with a default was saved as if the author had typed it. A required key nobody set still gets its default, so the save is accepted. A node created in the editor (from the palette, by drop, by the `add_node` command) still starts with every default in its config; only editing its config no longer adds more. Hosts that read defaults out of a saved config must resolve them from the schema. `SchemaForm` (form answers such as interrupt replies) still fills every default, also for a field the person cleared.
- `set_config` (console and WebMCP) checks a config value against its property's `type` (#73): `integer` accepts whole numbers only, `type` may be a list, and `null` is a value, so it is reported as a type mismatch unless the property's type lists `null` (and as an enum mismatch unless its `enum` lists `null`). A property with no usable type (absent, or an empty list, which the OpenAPI schema does not allow) puts no constraint on the value, as in the config form. Before, an empty type array reported a mismatch for every value, `1.5` passed an `integer`, and `null` skipped the type check.
- Request headers are merged by name without regard to case, in this order: the library's defaults, the `AuthProvider`'s headers, the headers configured for the endpoint (`config.headers[<endpoint>]`), then the request's own. Headers configured for an endpoint now win over the provider's, as `endpoint.headers` on dynamic schemas and API variables already did; before, the provider's won. Request headers may be given as a `Headers` object or a list of pairs. The typed workflow and node API client follows the same order, so it and every other library request handle auth, a 401 refresh and a 403 the same way.
- Request timeouts apply to each attempt, so the retry after a 401 refresh gets its own time, and a caller's own abort signal still works next to the timeout. The timeout covers waiting for the response, not reading its body, and works in browsers without `AbortSignal.timeout`. This covers the typed API client, dynamic schemas, API variables and the autocomplete requests.
- An interface id is the name the backend exposes, so it may use only lowercase letters, digits, `-` and `_`, and cannot be `__interrupt_id__`, which the runtime reserves. Typing anything else on a canvas tag, in the Ports tab or on an Interface tab card is refused with a message (the new `workflowInterface.tagIdFormat` and `workflowInterface.tagIdReserved`), and the `interface add`, `interface rename` and `interface expose … as` commands refuse it too. Ids already stored are kept: they load and show, are reported as an `interface-id-format` issue, and can be renamed. An id the editor proposes from a port (binding a new entry, the canvas tag, `interface expose` without `as`) is folded to that alphabet, so a port `userQuery` is offered as `user_query`.
- `FlowDropInstance` gains `readOnly` (whether agent edits are refused; `App` and `WorkflowEditor` keep it current from their `mode`), `provideReadOnly()`, `formatAllowlist` and `allowedFormatOptions()` and `provideFormatAllowlist()`. A host that mocks `FlowDropInstance` must add them.
- `@flowdrop/flowdrop/core` exports `InterfaceInputEdit` (the second argument of `CommandDispatch.editInterface`) and the command and result types of the new interface, ports, workflow, playground, duplicate and layout commands (for example `InterfaceExposeCommand`, `WorkflowGetResultData`, `LayoutResultData`).
- `globalExportWorkflow()` resolves to whether the file was produced (`boolean`); it resolved to nothing before.
- Smaller additions for hosts that build their own tools or fields: `CommandContext.formatOptions?`, `HostToolDescriptor.ungated?`, the `'null'` word in `ToolSchemaProperty.type`, and the `FormFieldWrapper` props `nullToggle`, `nullOnly`, `staleNull` and `hint` and the `FormSelect` prop `emptyLabel`.
- A save with `can.save: false` is refused in the editor, with the reason (the new `lock.saveForbidden` message), instead of being sent to the backend.
- `CommandDispatch.batchUpdate` takes `name`, `description`, `metadata`, `config`, `interface` and `playground` besides `nodes` and `edges`, and `CommandDispatch` gains an optional `editInterface`. A host that implements `CommandDispatch` itself (rather than using the editor's) must apply these keys in `batchUpdate`, or the new `interface`, `workflow` and `playground` commands report a change it did not make. Without `editInterface`, interface edits go through `batchUpdate` together with the Playground chat binding that follows them.

### Fixed

- The `AuthProvider`'s headers go with every request built from the host's own endpoint configuration (the endpoint paths, a per-endpoint base such as `signals.baseUrl`, an absolute endpoint URL), on any origin, as in 2.18. For URLs the backend supplies (autocomplete suggestions, label lookups and `valueParam` lookups, dynamic config schema URLs, API variable URLs and the save-as-a-copy URL) they are sent only to the page's own origin or under the API base, and only there do a 401 or 403 call `onUnauthorized` or `onForbidden`. The library decides this once, on the requested URL (a relative URL is resolved against the document's base, as `fetch` does; the page's origin is the address bar's). A request to which the provider adds headers does not follow redirects unless the caller set a `redirect` mode, so a backend that answers with a redirect (also `/path` to `/path/` on the same origin) makes the request fail; serve those endpoints without one. Two backend-supplied requests keep a wider base: "Save as a copy" may post to any path on the API's origin, as its copy URL may be, and a provider passed to a form (`ConfigForm`, `SchemaForm`) goes under the `baseUrl` passed to the same form, so a host's form on its own API still authenticates. Before, autocomplete requests (suggestions, label lookups and `valueParam` lookups) sent the headers of a provider passed through the form to whatever host the field's URL named, and API variable requests did the same with every provider. A host whose autocomplete, API-variable or dynamic-schema endpoint is on another origin should put the headers it needs on the endpoint. An API base with a query or fragment no longer affects which paths are under it, and a page with an opaque origin (a `file:` page, a sandboxed frame) never counts as the same origin.
- A cleared field now removes its key from the node's config instead of saving an empty value (#72). When the autocomplete cascade empties a dependent (its parent changed), or a person empties a text, textarea, number, select or autocomplete field, the key leaves the config; an optional key stays absent, and a required key with a default gets that default at the commit, the same before and after the form is shown again. Before, the key was set to `''` (or `[]` for a multiple autocomplete), which counted as provided and beat the default. An emptied field shows its default as placeholder text. Hosts' `onChange` and `onSave` receive a config without the key. A select whose options list `''` stores `''` when it is picked. A `''` or `[]` already stored is kept as it is, `null` is not treated as a clear, and checkboxes and switches, code, JSON, markdown and template editors and array fields with their own rows are unchanged. A nullable field (`['string', 'null']`, `['integer', 'null']`) clears like its plain type.
- Clearing a workflow's description in Workflow Settings stores an empty description; before, the old text stayed and came back.
- Explicit Save in `ConfigForm` and `SchemaForm` builds the config from the form's state, as `onChange` does, and no longer reads values out of the page's inputs (#72). The scrape wrote an autocomplete's search text over its value: a saved single autocomplete became `""`, and text typed into a multiple autocomplete's search box replaced the list with a string.
- In the default (blur) commit mode, the "null" toggle commits at once, like a checkbox, so toggling null on a text or number field is not lost where the browser does not focus buttons on click (#73).
- An `enum` that lists `null`, or a `oneOf` with a `{ "const": null }` member, no longer shows a "null" option in its select that stored the text `"null"` (#73); the "null" toggle sets it.
- An `enum` or `oneOf` select stores the member as declared: `{ "type": "integer", "enum": [1, 2] }` saves `2`, not `"2"`, which the backend refused. This covers single and multiple selects, also inside array rows, which no longer offer `null` as a text option either.
- A stored `null` shows as a muted "null" on every field, also one whose schema does not allow `null`, instead of an empty field with the default as placeholder, which looked like a key that was not set. Editing the field replaces it.
- A field with a type word no editor exists for (such as `mixed`) is edited as JSON. It was a text box, which showed an object value as `[object Object]` and saved that text.
- An editor mounted with `mode="readonly"` (on `App` or `WorkflowEditor`) refuses changes from WebMCP and the in-app AI Assistant with `LOCKED`, as a locked workflow does. Before, only a locked workflow stopped them, so an agent could edit and save a read-only editor. The host's own `runCommand` still works on a read-only mount, so a host can lay out a model it only displays.
- A layout command with `dryRun` (such as `beautify_layout`) is not counted as a change: it works on a locked or read-only editor, asks for no approval and is not skipped when the assistant may not change the layout.
- After a 401, the provider's `onUnauthorized` is called once per refresh. A request that was sent before a refresh finished and gets a 401 after it retries with the fresh headers instead of starting another refresh, so parallel requests no longer cause several refreshes or login prompts.
- A Playground input with no type is edited as JSON, like a config field with no type, and its example chips no longer throw on an example that is not JSON.
- A node's external edit link opens only `http(s)` and relative URLs. A link whose URL has another scheme is not shown, nor are the External Editor buttons, unless the host handles the click itself through `onExternalEdit`. `resolveExternalEditUrl` returns `''` for such a URL.
- The node inspector shows a node's port settings again when the node type has no config fields of its own (#34). Such a node has only a Ports tab, and the inspector opened on a Config tab it did not have, so the panel looked empty. It now opens on the first tab the node has. Broken since 2.12.0.
- A node's dynamic config schema request sends the host's `AuthProvider` headers (#75). `fetchDynamicSchema` skipped the provider, so authenticated backends answered 401. It now takes an optional trailing `authProvider` (`ConfigForm` passes its `authProvider` prop, or the instance's when the prop is not set), layers the provider's headers under the headers set on the endpoint (the endpoint wins on a clash), and on a 401 calls `onUnauthorized` and retries once. The schema cache is keyed by the API base as well as the URL, so two editors with different API bases no longer share entries; `invalidateSchemaCache` takes an optional endpoint config. `callbackUrlParam` is URL-encoded and placed before any `#fragment`.
- Node-status reads and the API connection test send the `AuthProvider` headers (#76), also when the API base is on another origin than the page. `getNodeExecutionInfo`, `getMultipleNodeExecutionInfo`, `fetchMultipleNodeExecutionInfo` and `getAllNodeExecutionCounts` take an optional trailing `authProvider` (the editor and the run controller pass the instance's), and the "test connection" request in `App` goes through the provider too. These requests now also send `Content-Type: application/json`, like the library's other API calls, so a cross-origin backend sees a CORS preflight for them. A 401 or 403 on them now reaches the provider's `onUnauthorized` and `onForbidden`, as for other API calls.
- Deleting the Playground's current session stops polling it.
- Under Vite dev, nodes of the `default` type render their cards again (#67). The built-in node list was built while its module loaded, inside an import cycle with the instance store, and Vite's dev prebundle registered `workflowNode` without its component, so those nodes rendered as empty 0x0 boxes. Each instance now builds the list when it is created, with the new `createBuiltinNodeComponents()` (from `@flowdrop/flowdrop/editor`). `BUILTIN_NODE_COMPONENTS` stays exported but is deprecated: it is still built while its module loads, so under Vite dev it can still lack a component. A host that registers the built-ins itself should switch to `createBuiltinNodeComponents()`.

## [2.18.0] - 2026-11-10

### Added

- Editor lock: a host can lock the editor with the new `lock` option (`App` prop and mount option) or at run time with `app.setLock(lock | null)` / `instance.lock.set(...)`. The shape is `{ reasons: [{ kind, message, url? }], actions: [{ id, label, primary? }] }`. While locked, nothing can change the workflow (canvas, config panels, console, shortcuts, undo, a dropped workflow file, a node dropped from the palette), Save and Import are disabled (Import is also disabled with `mode="readonly"`; a Save the host adds through `navbarActions` stays enabled; a person's save while locked, Ctrl/Cmd+S included, saves nothing (the browser's Save Page does not open) and shows "The editor is locked, so nothing was saved.", new message `lock.saveRefused`), and a banner above the canvas lists the reasons (plain text, an optional "Learn more" link for `http(s)` and site-relative URLs) and the action buttons. Selecting, panning, zooming, inspecting (array rows open and close, text and code fields are read-only, so their values can still be selected and copied) and testing in Test mode still work. A field being typed in when the lock arrives keeps that last edit, including a caption's text or a port's name being typed on the canvas. Edits made before the lock arrived are still unsaved, and Save keeps showing it. A lock set for one mount does not carry into the next mount of the same page. Restore on the stored-draft offer while the editor is locked restores nothing and keeps the draft, so it is offered again when the workflow next opens. The canvas toolbar stays on a locked editor (Edit | Test, Run, the run bar): Run on a locked workflow runs the saved version, and with unsaved changes it says so. An editor opened locked keeps the stored draft (autosave does not delete it) and offers it once the lock is removed. `mountWorkflowEditor` takes `lock` and `onLockAction` too. A pressed button calls the new `onLockAction(id)`; the host answers it, and "Edit anyway" is just an action the host answers by removing the lock (`null`). New exported types `EditorLock`, `EditorLockReason`, `EditorLockAction`; `NavbarAction` gains an optional `disabled`; `Navbar` gains an optional `onDisabledSave` (called when Ctrl/Cmd+S is pressed while the first action, Save, is disabled), and Ctrl/Cmd+S with a disabled Save no longer opens the browser's Save Page; the new messages are `lock.title` and `lock.learnMore`. With no `lock`, nothing changes.
- While the editor is locked, `runCommand`, the Console and the WebMCP tools answer a command that would change the workflow with the new error code `LOCKED` (type `CommandErrorCode`) instead of failing silently; WebMCP answers `LOCKED` before it asks the person for approval, and `save` does the same; reads and view commands (select, zoom, pan) still run. With no lock, nothing changes.
- A read-only or locked canvas no longer reacts to Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. While the editor is locked, undo and redo do nothing at all and leave the history where it is.
- The save dialog handles a refused save: when the backend's impact check says `refused`, it says the change can't be saved while N places use it, lists them, and offers Save as a copy (POSTs the draft to the check's `copyUrl`: a path from the site root, resolved against the page and not the API base, or a URL on the site's or the API's origin) and Discard my changes (throws away every unsaved edit, history included, and its stored draft, loads the saved version and calls `onWorkflowLoad`; offered when the workflow has an id). The number counts only the places that break; with none it says "while other things use this workflow". A backend that sends none of the new report fields behaves as before.
- Renamed inputs and outputs are listed with the places that use them (a place needs only a `label`; `url`, `message` and `enabled` are optional) and a box, "Also update these N places", unticked by default. A rename nothing uses does not interrupt saving (no dialog, autosave goes on), and the box shows only when some place uses a rename. The save request then carries a top-level `followRenames: true|false`. A save the backend refuses with `WORKFLOW_IN_USE_BREAKING` opens the same refused dialog instead of an error toast; autosave does not open it, shows "Autosave is waiting" once for that version and tries again after the next edit. `globalSaveWorkflow` takes a new `onRefused(outcome)` option, called after the person answers a refused save: `'copied'`, `'discarded'` or `'kept'` (new exported type `SaveRefusalOutcome` from `/editor`). The mount's default WebMCP `onSave` (and the assistant's `save`) then answers `WORKFLOW_IN_USE_BREAKING` with what the person chose, instead of `UNAVAILABLE`.
- New event handler `onSavedAsCopy(copy, workflow)`, on the mount API (also for `app.save()`) and the `App` component. Without it the editor marks the workflow as saved (no "Leave site?" prompt, the original's stored draft is dropped) and follows the copy's `editorUrl` (a site path or an `http(s)` address; anything else is ignored); with no URL it shows a "Saved a copy" toast and stays as it is. An error thrown by the handler is logged and never reported as a failed save.
- New exported types `ImpactRename`, `ImpactRenamePlace` and `SavedCopy`. On `ImpactReport`, the new fields `refused`, `refusedMessage`, `copyUrl` and `renames` are optional, so code that builds a report keeps compiling.
- The run bar (and its screen-reader announcement, "Run is waiting for a worker.") says "Waiting for a worker" while a run is queued and the backend reports `activity.kind: 'waiting_for_worker'` on the pipeline status endpoint (or in the data a host passes to `onRunStatus`). Once the run is done, the run bar link reads "View result" and opens the run page. New messages `waitingForWorker`, `viewResult` and `viewResultTitle`; the run status payload type gains an optional `activity` (`{ kind }`). A run opened from the Runs list, or started by the host, has its status read once right away, so the wait shows at once instead of after the first poll interval. A backend that sends no activity behaves as before.
- When the editor starts a run through the built-in `workflows.run` endpoint (no host `onRun`), the launch request carries `origin: 'editor'`, so the backend can show where a run was started. A host's `onRun` starts the run itself, so no `origin` is sent for it. The launch options gain an optional `origin`; a backend that does not know the field ignores it.
- The OpenAPI spec (`@flowdrop/flowdrop/openapi`) documents the impact check, the copy endpoint, `followRenames` on update, the `WORKFLOW_IN_USE_BREAKING` and `WORKFLOW_MANAGED` refusals, the run endpoint with `origin`, and `activity` on the pipeline status.

## [2.17.0] - 2026-11-04

### Added

- Save asks before a change that breaks or switches off what uses the workflow, listing what is affected and asking to save anyway (needs the new optional `workflows.impact` endpoint). The dialog opens on Cancel and is a native modal dialog.

- **Field schema for every editor setting.** `SETTINGS_FIELD_SCHEMA` (and the `SettingsFieldSchema` type),
  exported from `@flowdrop/flowdrop/settings`, describes each setting: its type, a short label and the
  values it allows.

- Publishing a generic port (data, value, ...) suggests the id, title and type from the node instead of data, data_2 and Mixed.

- New interface rows open their Title, Description, Required and Example fields; Mixed and untitled inputs are flagged.

- Toasts accept `actions` (several follow-up buttons); a toast with actions stays until it is closed.

- The navbar's main action (Save) shows a dot and says 'Unsaved changes' while the workflow has changes that are not saved.

- mountFlowDropApp asks the browser to confirm leaving the page while there are unsaved changes (`features.confirmUnsavedLeave`, on by default).

- When a stored draft differs from the loaded workflow, the editor offers Restore or Discard (and says when the workflow was saved after the draft).

- A compare dialog lists the steps, wires, interface and chat settings that differ between two versions of a workflow.

- A save refused with 409 CONFLICT shows Keep mine / Load theirs / Compare instead of a plain error.

- Edit mode has a Run button (`features.runButton`, on with the default endpoint config; `false` turns it off): it saves unsaved changes first, then starts the workflow through `host.onRun` or the `workflows.run` endpoint and shows the run on the canvas.

- Run opens a form built from the workflow interface's inputs and remembers the last values for the page.

- The run pill links 'Open run' when `features.adminLinks.run` is set; a queued run says it waits for the site's queue.

- Doctor remedies with `params.automatic: true` are applied by the editor when their problem first appears after load, as one undoable edit with an Undo toast.

- The Problems indicator shows 'Checking...' for a slow check and 'Check unavailable' with Retry when the check fails, instead of staying blank.

- The editor offers a 'Skip to the canvas' link, and mountFlowDropApp accepts navbarTitleLevel to render the title as the page's H1.

- Node search in the palette and the swap picker ranks exact name and keyword matches first.

- A palette item can be added by click or Enter: next to the selected node, else in the middle of the view.

- Port pins can be reached with Tab; Enter opens the port menu with 'Connect to…'.

### Fixed

- Drafts carry `metadata.baseRevision`, include interface and Playground edits, and are removed when the workflow is saved; `draftFingerprint` is exported.

- Run asks for a workflow's inputs also when it has no Playground settings.

- Autosave never opens the impact question: a save that needs an answer is skipped, the workflow stays unsaved, and an info toast says once that autosave waits for Save (no further impact request until the workflow changes). A 401 or 403 from the impact route counts as no impact check, like 404 and 405.

- Doctor's Undo only undoes the automatic fix, and its toast goes once the history moves on. A reload never applies an automatic fix again.

- The save conflict toast follows `showToasts` and `onApiError`.

- Host `messages` reach the impact dialog, the draft offer, the conflict toast and the Doctor toast.

- A stored draft stays while its Restore or Discard offer is open, however long the offer waits.

- Port pins are Tab stops only on the selected node, not on every node; the palette adds one node per key press (Enter on key down, Space on key up).

- A generated interface id keeps accented letters as plain letters (`Übersetzung` gives `ubersetzung`).

- "Connect to…" lists trigger pins under "Other types" when connecting a data port, and data ports when connecting a trigger pin.

- Port and interface pickers show each node's own title, and add the node id when two nodes share a name.

- An edit made while a save is in flight stays unsaved instead of being marked saved. `WorkflowStore.markAsSaved(version?)` takes the edit version the save was taken at, and `globalSaveWorkflow`'s `onMarkAsSaved` receives it.

- A second save while one is in flight joins it instead of sending the old revision again (which the server refused as a conflict). A Save pressed during an autosave that is waiting for the impact answer asks the question itself.

- The impact question comes before `onBeforeSave`, so a cancelled question never leaves a host with `onBeforeSave` and no outcome hook; Cmd+S or autosave while the question is open no longer moves the focus out of it.

- The save conflict choices stay on screen after Compare is cancelled or loading the saved version fails (toast actions accept `keepOpen`); the compare dialog heads its shared list 'Different in the two versions' and names steps by their title.

- The Run form and the compare dialog take the editor's skin; the Run form no longer closes when a text selection ends over the backdrop.

- The Problems indicator announces 'Checking...' and 'Check unavailable' to screen readers; a new automatic fix replaces the previous Undo toast; an impact question closes when its editor is destroyed.

## [2.16.0] - 2026-10-24

### Added

- **Autocomplete URLs relative to the API base** (#49). An `autocomplete.url` without a leading
  slash (`secrets/options`, or `./secrets/options`) resolves against the editor's
  `endpointConfig.baseUrl` in every form (config panel, `SchemaForm`, interrupt forms), so a backend
  can name its own option endpoints and they work behind any API base, including a hub's proxy mount
  such as `/api/flowdrop/remotes/{id}`. `https://…` and `//host/…` URLs are used as given, and a
  `/path` URL stays relative to the site (as in the docs' `/api/users/search` example);
  `SchemaForm`'s `baseUrl` prop still goes in front of it. A `SchemaForm` given a `baseUrl` prop
  resolves no-slash URLs against the prop instead (as a standalone `SchemaForm` always did); with
  neither it is used as given, with a logged warning. Malformed URLs are refused, so nothing is
  fetched and one error is logged per URL; the rule is in `docs/config-schema-guide.md`. Query
  parameters now go in front of a `#fragment` instead of into it.
- **Interrupt forms send the editor's auth with autocomplete requests.** `FormPrompt` has no
  `authProvider` of its own, so its autocomplete fields went out without auth. They now use the
  instance's auth provider for requests to the page's own origin or under the API base, judged by
  the URL as the browser resolves it, not by its text. Requests to other hosts, including a
  `baseUrl` prop pointing elsewhere, still use only the form's provider.
- **`App` takes a `navbarEnd` snippet.** It renders at the navbar's trailing end, before the settings
  gear, so a host can put its own controls there, such as a user menu. `Navbar` already had this as
  its `end` slot; `App` now forwards it. It shows only when the navbar does. `mountFlowDropApp`
  takes `navbarEnd` as an element callback, `(target: HTMLElement) => void | (() => void)`, so
  hosts without Svelte snippets can fill the slot. It is called with the element once that is in
  the page, and the function it returns runs on cleanup. A
  callback that throws is logged and skipped, and `mountFlowDropApp` warns when `navbarEnd` is
  given while `showNavbar` is off.
- **`@flowdrop/flowdrop/ui` exports the editor's design-system components.** The primitives
  (`Button`, `Card`, `Checkbox`, `Chip`, `Combobox`, `Composer`, `EmptyState`, `Field`, `IconButton`,
  `Menu`, `Notice`, `PanelHeader`, `Segmented`, `Select`, `StatusPill`, `Switch`, `Tabs`, `Toolbar`,
  `ToolbarSeparator`), the surfaces (`SurfaceOverlay`, `TabbedSurface`) and `Input` and `Textarea`, so a
  host can build its own pages from the same components and `--fd-*` tokens as the editor. The entry is
  **experimental** in 2.x: names and props may still change in a minor release while the design system
  settles. It becomes semver-stable no later than 3.0, so pin a minor version (`~2.16.0`) if you use it.
- **`skinCss` and `graphiteSkin` give a host's own pages the editor's look.** `skinCss(graphiteSkin)` returns
  the Graphite tokens as CSS for `:root` (or another selector, e.g. `.flowdrop-scope`), with the dark
  palette under `data-theme="dark"` on that same element. Load `tokens.css` first and add the result as a
  stylesheet. Both are exported from `@flowdrop/flowdrop/ui`. The components' base styles apply inside
  `.flowdrop-root`, `.flowdrop-scope` or `.flowdrop-portal`, so wrap host content in one of them. A
  `SurfaceOverlay` opened inside a `.flowdrop-scope` wrapper keeps the wrapper's skin, although it is
  moved to `<body>`, and follows the wrapper's `data-theme`; set one on the wrapper, or the overlay
  follows the editor's stored theme setting. The entry
  also exports `tabId` and `tabPanelId` and the prop types `MenuItem`, `MenuEntry`, `MenuGroup`,
  `MenuSeparator`, `SegmentedOption`, `SelectOption`, `StatusPillStatus`, `SurfaceTab`, `TabItem` and
  `FlowDropSkin`.

### Changed

- **An autocomplete `url` without a leading slash now resolves against the API base** (#49). Until
  2.15 the config panel and interrupt forms fetched `secrets/options` relative to the page's URL, as
  the browser resolves it. A backend that relied on that must send a `/path` or absolute URL
  instead.
- **`@flowdrop/flowdrop/webmcp` is labelled experimental from 2.16.0**, like the new `./ui` entry;
  releases up to 2.15 keep their usual semver promise. WebMCP is
  still behind a browser origin trial, and the adapter already changed shape in a minor (2.8.0). Its
  names, options and tool shapes may change in a minor release; every change is listed here. This
  covers the `webmcp` option of `mountFlowDropApp`. The README's entry table lists it now, with a note
  on what experimental means.

## [2.15.2] - 2026-10-18

### Fixed

- **A config section you opened stays open while you type in it.** A collapsed group such as General
  folded shut again on every keystroke, because the form rebuilds its UI schema on each change and the
  group kept re-applying its `defaultOpen`. `defaultOpen` now only sets where a group starts; after that
  the user's toggle decides.

## [2.15.1] - 2026-10-17

### Fixed

- **An autocomplete dropdown that opens above its field stays next to the field.** When there was too
  little room below, the list was meant to open above the field but stuck to the top of the window
  instead, which is where the third field of a cascade usually ended up.
- **A filled autocomplete field shows its label when the form opens.** It used to show the stored value
  (`org-acme` instead of "Acme Corp") until the field was focused, because labels were only learned from
  suggestions. When the field's config allows an empty query (`fetchOnFocus: true` and `minChars: 0`), it
  now sends that empty query once when the form opens, and again when an undo or external edit brings in
  values it has no label for: one extra request per filled field. Only values in that response get a
  label, so an endpoint that returns just its first page leaves the others showing the stored value, as
  do other configs until a search returns them. The request goes through the auth provider like any
  other, so a `401`/`403` from it reaches `onUnauthorized`/`onForbidden` when the form opens. It runs
  beside the field's own requests: no spinner, no error in the dropdown (a failure is only logged), and
  focusing the field still loads its suggestions as before.
- **An autocomplete field keeps its loading state while a newer search is in flight.** A cancelled
  request used to clear the spinner of the search that replaced it, and left that search impossible to
  cancel, so results for old dependency values could still land after a dependency field changed.
- **An autocomplete search that times out says so.** After 5 seconds the request was cancelled like a
  superseded one, leaving an empty list with no error and no retry. It now shows "The request timed
  out" (`form.autocomplete.timedOut`, translatable like the other messages) with the retry button.
- **Requests that get a `401` at the same time share one `onUnauthorized()` call.** Each used to call it,
  so a form whose autocomplete fields looked up their labels with an expired token refreshed it (or
  asked for a login) once per field. They now wait for the one call and retry with its result; the next
  `401` after it settles calls it again.

## [2.15.0] - 2026-10-16

### Added

- **`runCommand` on the object `mountFlowDropApp` and `mountWorkflowEditor` return** (#53).
  `await app.runCommand('layout auto')` runs one Command Console command (a line, or a parsed
  `Command`) against the mount's workflow and resolves with its `CommandResult`. It waits for the
  workflow to load, so it can be called right after mounting, and it is one undo step like the
  console. `{ baseline: true }` makes the result the workflow's clean starting point (not dirty,
  undo history cleared) and is refused with `code: 'DIRTY'` when there are unsaved changes; it does not
  call `onDirtyStateChange` or `onWorkflowChange`, and `undo`/`redo` cannot run as a baseline. A `Command`
  object is checked before it runs: an unknown type or a missing or mistyped field resolves with
  `code: 'INVALID_ARGUMENT'`. The promise never rejects (a command that throws resolves with
  `code: 'INTERNAL_ERROR'`). Works on read-only mounts. A command's UI actions (select, open config, fit/zoom/pan) are applied by the
  `mountFlowDropApp` shell and dropped by `mountWorkflowEditor`.
- **`onExternalEdit` event handler** (#55). A node's `externalEditLink` can now be handled by the host
  instead of navigating away: the handler receives copies of `(node, link)` and resolves with the node's new config
  (it replaces the config, as one undo step, and is copied) or with nothing to leave the node as it is.
  Field edits still pending in the form are committed before the handler is called. It covers every
  place the link opens: the inspector row ("Runs … ↗"), the form buttons and the empty state. The link
  keeps its `href`, so middle-click and "copy link" still work. `ConfigForm` takes the same `onExternalEdit`
  prop. While the editor is read-only or locked the handler is still called but its result is not written.
  Without the handler nothing changes.
- **`Command`, `CommandResult`, `CommandErrorCode`, `ConfigValues` and `ExternalEditLink` types** are
  exported from the main entry and `./editor` too, so hosts can type `runCommand` and `onExternalEdit`
  without importing `./core`.

### Deprecated

- **`ExternalEditLink.callbackUrlParam`.** It never had any effect, because nothing passes a callback URL.
  Use `onExternalEdit` to get the config back from the host's form.

### Fixed

- **`mountFlowDropApp` passes `workflowSettingsSchema` on to the editor** (#54). The option existed on
  `App` but the mount function dropped it, so hosts mounting through the public API (the IIFE build
  included) could not add their own Workflow Settings fields. Their values are stored in `workflow.config`.

## [2.14.0] - 2026-10-16

### Added

- **Console `clear --all`.** Removes everything `clear` does and also the workflow's interface and the
  Playground chat settings.
- **`NodePort.exposureLocked`.** Port metadata for a node type that always shows a port: the instance
  `ports` config can't hide it, and `exposedByDefault` is ignored for it. The Ports tab shows the port's
  "on" eye with a lock badge and no toggle.

### Changed

- **The "Default" theme is now called "Classic".** It was never the default: the editor opens in
  Graphite. Its id is `'classic'` (`classicTheme`), and Settings → Theme lists Graphite first. A
  settings snapshot or Drupal config that says `'default'` loads as `'classic'`, and
  `resolveTheme('default')` still returns it.
- **Console `clear` keeps the interface.** Its entries stay, with their bindings dropped, and the Playground
  replies are removed, all in one undo step.
- **A wired port can't be hidden in the Ports tab.** A shown port that still has connections keeps its eye,
  with a link badge; activating it says to remove the connections on the canvas first. Locked ports use the
  same eye with a lock badge. A port on the workflow interface can't be hidden either: its eye gets a tag
  badge and says to remove it from the interface first.

### Deprecated

- The theme name `'default'` and the `defaultTheme` export. Use `'classic'` and `classicTheme`;
  the old names are removed in 3.0.

### Removed

- **The `.flowdrop-btn--icon*` classes in `base.css`.** Every icon button in the library uses the
  `IconButton` primitive, which has its own styles.

### Fixed

- **Deleting a node drops the Playground replies that named it.** A workflow with such a reply was refused
  when saved. The replies are dropped whichever way the node is removed (canvas, console, `clear`), and when
  that empties the chat settings, the interface's old `turn` marks no longer take over as the chat.
- **"Hide unconnected ports" no longer counts a locked port.** A port the node type always shows is left
  alone, as in the Ports tab.
- **Editing ports keeps entries for ports the node doesn't have.** The Ports tab and bulk Show/Hide used to
  drop a stored `ports` entry whose port the node type no longer lists; they now keep it, as Tidy up already
  did. All three write `ports` the same way.

## [2.13.0] - 2026-10-14

### Added

- **`playground` mount option.** `mountFlowDropApp` (and the `App` component) take
  `playground: { pollingInterval?, shouldStopPolling? }`, which configures the editor's docked Playground
  (Test mode); it had no way to set them. A backend that leaves a session `completed` or `failed` after a
  turn can now stop polling there; unset, the defaults are unchanged (1500 ms, stop on `idle` only). Type:
  `EditorPlaygroundConfig`, exported from `@flowdrop/flowdrop/editor` and `/playground`. fdnpm#46.

## [2.12.0] - 2026-10-14

### Added

- **Test mode.** An **Edit | Test** switch in a toolbar at the canvas's top-left. Test docks the Playground in
  the left slot (below 1200 px a drawer over the canvas), targets the editor's current workflow including its
  unsaved edits, and creates the test session on the first send. The session and a running run survive
  switching back to Edit. With nothing selected there is no right column; clicking a node opens its inspector
  as a 360 px sheet over the canvas, on a **Last run** tab (status, duration, timestamps, tokens, input,
  output, error). `N` opens the node library as a popover, `T` toggles the mode.
  - The mode is held per instance: `fd.editorMode` (`EditorModeStore`: `current`, `isTest`,
    `set('edit' | 'test')`, `toggle()`, `onChange(listener)`; type `EditorMode` from `core`). Start in Test with
    the `editorMode` prop of `App` or the `editorMode` mount option, follow changes with `onEditorModeChange`.
    Test only takes effect for a saved workflow on an editable canvas (`mode: 'edit'`, no `pipelineId`);
    `features.testMode: false` removes the switch. `WorkflowEditor` takes `editorMode`, `onEditorModeChange`,
    `showRunBar` and `onOpenTest`.
  - The docked Playground's header is a **history chip** (Conversations the Playground created, plus **New
    conversation**, and the Runs of the open one; picking a run calls `fd.playground.pinExecution`) and a **⋯
    menu** (**Expand steps by default**, **JSON view**, **Playground settings**, **Refresh**, **Reset stuck
    session**).
  - **Save & send**: Send (and Run) read "Save & send" while the workflow has unsaved edits; the editor saves
    first and nothing is sent when the save fails. `fd.runs.needsSave` and `fd.runs.saveFirst()`.
  - A **"Saved: new version" divider** marks where the workflow changed between runs. Needs
    `GET /sessions/{id}/runs` (FlowDrop for Drupal 2.7.0; in the OpenAPI spec, optional endpoint
    `sessions.runs`, `PlaygroundService.getSessionRuns()`): a server without it answers 404 and the editor shows
    no dividers and no error. `fd.playground.sessionRuns`, `fd.runs.loadSessionRuns()`; `isRunStale()` and
    `versionDividersFromRuns()` from `playground`. Sessions carry `thirdPartySettings`; the Playground's own are
    marked `flowdrop_playground.created` (`PLAYGROUND_SESSION_MARK`, `isPlaygroundSession()`,
    `playgroundSessionsOf()`), and the history lists only those.
  - A **Runs list** in the toolbar (`features.runsList`, default on; Test mode only) lists the workflow's past
    runs from `endpoints.pipelines.list`; opening one shows its node statuses on the canvas. Optional
    endpoints `pipelines.rerun` and `pipelines.cancel` add Re-run and Cancel; `features.adminLinks`
    (`{ runs?, run? }` URL templates) adds "Open in admin" links.
  - **Message-to-node links**: a reply's "via <node>" label selects the node, opens its Last run tab and brings
    it into view, and hovering lights the node on the canvas (`fd.highlight`). `NodeJobExecution` gains `input`
    and `output`; `canvasFocusNode(id)` on `WorkflowEditor`.
  - A **form-first Playground**: a workflow with inputs and no chat opens on an **Inputs** card (one field per
    input, JSON fields for array and object inputs with example chips, **Run** also on ⌘↵ / Ctrl+↵, **Fill from
    last run**); chat plus inputs folds the inputs into one row above the composer.
- **Run state per instance.** `fd.runs` (`RunController`, from `playground`; types from `core`) holds the
  session and run executors that used to live inside the Playground component, shared by the Playground, Test
  mode and the Console. `fd.runs.activeRun` (`ActiveRun`), `stopRun()`, `dismissRun()`, `isLive`,
  `requestNodeStatuses()`, `loadNodeStatuses(pipelineId?, workflow?)`, and `wrapHostHooks(hooks)`, which routes
  a host's `onRun` / `onRunStatus` through the controller (the hooks answer as before; a host run is followed
  only when `onRunStatus` is supplied). `fd.runs.stopHostPolling()` ends a host run's status poll; `app.destroy()`
  and `fd.runs.dispose()` call it. `fd.playground.onSessionStatusChange(listener)` is a synchronous listener
  (unlike `subscribeToSessionStatus`, which batches). `stripExecutionInfo(nodes)` from `core`.
- **Run status on the canvas.** Run status of the nodes lives in `fd.playground.nodeStatuses`
  (`nodeStatusFor(id)`, `setNodeStatuses`, `clearNodeStatuses`), so an edit no longer wipes the badges and two
  editors on one page never share statuses. Nodes show a labelled pill (Running, Completed, Waiting for you,
  Failed, Skipped, with ×N for repeats), centred on the node's top edge at screen size; in Test mode the node
  border takes the status colour and a node whose configuration changed since the shown run gets an `edited`
  mark. Edges between a completed node and a reached node draw as hot (class `flowdrop-edge--hot`; never
  written into saved edges). A run pill in the toolbar shows the live run (running, waiting, failed, done,
  stopped) with **Stop**, **Open** (needs `onOpenTest`) and **Ask the Assistant**, and fades when the run
  ends; changes are announced politely.
- **Console `session` commands**: `session send "…"` (triple-quoted for several lines), `session run
[key=value …]`, `session stop`, `session new`, `session status`. Console only: not part of the editing
  commands, the Assistant or WebMCP. A batch containing a `session` line is refused before anything runs.
- **Run context for the Assistant.** A run can be attached to the AI Assistant (a run chip, **+ Attach a
  run**, **Ask the Assistant** on a failed node or run); the tool-calling chat request then carries
  `attachedRunId` (`ChatRequest.attachedRunId`; a server without run tools ignores it). `fd.attachedRun`
  (`attach(id, hint?)`, `detach()`, per instance). Needs fddo 2.7.0 (`site_get_run`, `site_get_node_run`).
- **Problems indicator.** With the optional endpoints `workflows.diagnose` and `workflows.remedy` set, the
  navbar lists the draft's problems, nodes carry a badge, and a remedy applies as one undoable edit. A backend
  without them shows nothing.
- **Graphite theme** (`theme: 'graphite'`, light and dark), the new default (see Changed): near-black primary
  action, one blue accent for selection, focus and running, separate green / amber / red for run status, 4 px
  radius, 1 px rules; every text pair passes WCAG AA. Its font is Inter, shipped as the opt-in stylesheet
  `@flowdrop/flowdrop/styles/fonts/inter.css` (variable, Latin, 47 KB, OFL); without it the editor uses the
  system font. Graphite carries a redesigned node card (header, category tile, port rows on a fixed grid, exec
  pin), calmer notes (20 px height snap), top-centre toasts, a terminal-style Console and flat form rows; the
  card structure, notes and toasts apply to every theme.
- **`colorScheme` mount option** (`ColorSchemeOption`, `HostColorSchemeValue`; `mountFlowDropApp` and
  `mountPlaygroundApp`): `colorScheme: { host: { value: 'light' | 'dark' | 'auto', label, subscribe? } }` adds a
  fourth choice, `'host'` (`ThemePreference` gains it), shown verbatim as `label` in the navbar's Appearance menu
  and Settings. With it `'host'` is the default; a stored preference the user never chose moves to it, an
  explicit Light or Dark is kept. `host.subscribe` re-resolves on live changes and is released by
  `app.destroy()`. Without the option nothing changes.
- **`branding`** option on `mountFlowDropApp`, `mountPlaygroundApp` and `App`:
  `{ logo?: string | Component; name?: string; logoAlt?: string; href?: string }` (type `NavbarBranding`). `logo`
  replaces the wordmark (image URL or component, max 24 px high), `name` replaces "FlowDrop" in the page title
  and the logo's label, `logoAlt` overrides the alt text, `href` links the logo. The default wordmark is
  labelled with the `navigation.appName` message, which also drives the page title.
- `FlowDropThemeConfig.display` (`nodeIcon`, `sidebarList`, `sidebarSearch`, `sidebarHeader`, `navbarActions`;
  type `FlowDropDisplayConfig`): typed layout switches, used by the `minimal` theme. A skin can name a `font`
  (a CSS font-family; the host loads the face).
- New `@public` design tokens: run-status roles `--fd-status-{running,completed,waiting,failed,skipped}` and
  `-soft`, control heights `--fd-control-sm` / `-md` / `-lg` (24 / 28 / 32 px) and `--fd-panel-header` (40 px).
- **Zoom tiers.** The canvas draws a node at up to four levels of detail by zoom (full, outline, glyph, map),
  published as `data-fd-zoom` on `.flowdrop-root`. The `editor.zoomTiers` setting (`ZoomTierConfig`,
  `ZoomTierName` from `settings`) gives the zoom each tier starts at; default
  `{ full: 0.75, outline: 0.45, glyph: 0.25, map: 0 }`, `{ full: 0 }` turns tiers off, an invalid value falls
  back to the default with one console warning. Settings > Editor > Zoom levels edits it.
- **Node layout.** Commands `layout node inspect <nodeId>` and `layout node beautify <nodeId>
[column|ports|align|clear|all] [--dry-run]`, both with `--gap-x` / `--gap-y`, and the WebMCP tools
  `inspect_node_layout` and `beautify_node` (`gapX` / `gapY`). Settings `editor.layoutGapX` / `layoutGapY`
  (defaults 120 / 40 px) set the spacing the layout keeps. Loopbacks (`loop_back` edges) are drawn as return lanes
  (out of the source, under the loop body, back along a lane) instead of a curve through the cards, and layout
  keeps those lanes free. A card's interface tags count as part of the card.
- **Tidy up.** A broom in the canvas controls and **Tidy up** (⇧⌥T) in the pane menu run the graph layout; **Tidy
  node** (⇧S) in the node menu tidies one node. One undo step each. The toast says what changed, how many
  overlaps are left and anything that got worse; a layout that would not improve is left alone. Graphs over
  120 nodes are refused (`TOO_LARGE`; tidy single nodes instead). See Changed for `layout beautify`.
- **Ports.** **Hide unconnected ports** / **Show hidden ports** in the node menu (data ports only), **Connect
  to…** in a port's menu (a searchable picker of compatible ports on other nodes), and ports ready to receive
  light up while a wire is dragged. Nothing is ever blocked by type: compatible ports are highlighted, the rest
  dulled. A wire being dragged aligns magnetically with a port on the target.
- **Interface tags on the canvas**: a published port shows a tag beside it (rename, remove, or expose a port
  from its menu), and a trigger shows a read-only `event:<node-id>` tag beside its event input, with a hover
  explanation. A trigger's event input cannot be wired, hidden or published. `EVENT_PORT_ID`,
  `RESERVED_INPUT_EVENT_PREFIX`, `isTriggerNode`, `isTriggerEventInput`, `isEventInputConnection`,
  `reservedInputs`, `isReservedInputName` and `ReservedInput` are exported from `editor`.
- New settings: `editor.showNodeDescriptions` (default off; a 60 px band under every node's header when on),
  `ui.sidebarWidths` (`{ nodes: 280, assistant: 380 }`, the resizable left column per tab) and
  `ui.sheetWidths` (`{ workflow: 420 }`, the resizable workflow-settings sheet).
- WebMCP: `getBridgeController()` and `createBridgeController()` (`WebMCPBridgeController`, `BridgeStatus`,
  `BridgeTool`, `BridgeSnapshot`) from `webmcp`, a typed controller over the desktop bridge widget; the editor
  shows a bridge button as the last segment of the zoom controls.
- A flat row list for small array fields (inline-edit cells, a default mark for `x-item-ref` arrays).
- Messages: `connectTo.*` (including `optionCurrent`, `optionTaken`), `form.array.movedTo` and the other
  `form.array` row messages, `layout.zoomLevelsTitle`, `layout.zoomLevelsHelp`, `nodes.configure`,
  `nodes.configureTool`, `nodes.configureIdea`, `notice.dismiss`, plus new groups for the features above:
  `tidy`, `runBar`, `runsList`, `doctor`, `nodeInspector`, `playground.header`, `playground.steps`,
  `playground.inputForm`, `statusPill`, `select`, `webmcp.bridge`, `workflowInterface` (tags) and `chat.tools.verbs`.

### Changed

- **Graphite is the default theme.** `DEFAULT_UI_SETTINGS.theme` is `'graphite'` (was `'default'`). An editor
  with no `theme` prop and no saved choice starts in Graphite; a browser that saved its settings keeps its
  theme. To keep the old look, pass `theme: 'default'`.
- **`<html data-theme>`.** The resolved colour scheme now lives on each editor's scope element, so two editors
  on one page can differ. `<html data-theme>` is still mirrored for compatibility (see Deprecated).
- **`getStatusColor` / `getStatusBackgroundColor` / `getStatusTextColor`** return `var(--fd-status-*)` instead
  of hex. They are valid in CSS only: host code that parses the hex value breaks.
- **`layout beautify`** (Console, WebMCP `beautify_layout`) now runs the same sweep as Tidy up instead of a
  spacing-only pass: it puts every card in its column, clears overlaps and tight spacing, reorders ports and
  straightens wires, keeps cards on the 20 px grid, and says so when nothing improved. `layout auto` aligns
  tops along chains and places y on the grid. `--gap-x` / `--gap-y` are validated against the 20 px layout grid:
  `INVALID_ARGUMENT` "a gap must be a non-negative multiple of the 20 px layout grid".
- **Settings.** A custom settings service's `getPreferences` may return partial settings. Grid size is 10 or
  20; any other stored value migrates to 20. `ui.consoleHeight` defaults to 220 (was 300).
- **Token scales collapsed** (values move, names stay). Type is 11 / 12 / 13 / 15 / 20 / 24 px (`--fd-text-sm`
  14 → 13, `--fd-text-base` 16 → 15, `--fd-text-lg` 18 → 20); spacing sits on a 4 px grid (`--fd-space-2xs` 6 →
  4, `--fd-space-sm` 10 → 8, `--fd-space-lg` 14 → 12); `--fd-radius-md` 6 → 4 px. Sites that override these
  tokens are unaffected.
- **Lighter frame.** The navbar is 48 px (`--fd-navbar-height`, was 60). The status bar under the canvas is
  gone: the node count sits in the zoom control, with the cycle warning. The minimap is 120×72 and hides when
  the canvas is under 800 px wide (`showMinimap` still wins). The Console is a strip along the canvas's bottom
  edge (opens at 220 px, height saved). One panel header and one composer are shared by the Playground, the
  Assistant, the inspector, settings, overlays and the Console.
- **The AI Assistant** is a tab beside Nodes in the left slot, in Edit mode only; it keeps its conversation
  across tab switches and Test mode. `consolePlacement` places the Command Console alone and the console
  toggle opens only the Console; `consolePlacement: 'sidebar'` stays valid and `features.assistant: false`
  still hides the Assistant. A host that set `disableSidebar` keeps the Assistant as a tab of the console group
  (until 3.0). `bottomPanelTab: 'chat'` in stored settings is accepted and ignored.
- **Playground steps fold into one row per turn** ("8 steps · 82 ms · 1 waiting"), opening a compact table; a
  failed step's error stays visible; the turn's run notices fold in. **Expand steps by default**
  (`playground.expandSteps`, off) keeps them open. The status badge's hover details panel is gone: those facts
  are in the inspector's Last run tab, and `status.overlay.tooltip` takes only `{ status }`.
- A workflow's settings open as a resizable sheet over the canvas. Toasts appear top-centre under the navbar
  (at most three, one success at a time); a toast with an action stays until closed and every toast is
  closable (the label comes from `notice.dismiss`).
- The Playground's "Nothing will reply here" notice sits in the empty conversation with a **Playground
  settings** button. A refused Run (missing input, or the server's 400) is shown under the Run button, not in
  the banner (`fd.playground.launchError`). A turn started by Run without a typed message reads "Started a run"
  instead of an empty bubble. A form input of array or object type is sent as parsed JSON; invalid JSON stops
  the run with "Not valid JSON for its type" (`InterfaceInputsResult`'s failure branch gains `invalid`).
- A saved or exported workflow no longer contains a node's `executionInfo`. The standalone Playground sends a
  `predefinedMessage` starting with `/` as typed instead of reading it as a slash command.
  `nodeExecutionService.fetchMultipleNodeExecutionInfo` rejects on a failed read (`getMultipleNodeExecutionInfo`
  still never rejects).
- `ConfigPanel`'s `onClose` is optional; `NodeSidebar` takes a `popover` prop.
- `flowdrop:refresh-status` dispatched on one editor's mount container refreshes only that editor; dispatched
  on `document` it still reaches all.
- Internal class names changed with the shared panel header, composer and steps rows (override CSS that targets
  them): `.flowdrop-status-bar*`, `.flowdrop-text--error`, `.flowdrop-console-toggle`,
  `.execution-console__header|__icon|__title`, `.message-stream__log-group*`, `.playground__vertical-resizer*`,
  `.form-prompt__form-wrapper`, `.chat-input__textarea|__send-btn|__stop-btn|__run-btn|__command-feedback-dismiss`,
  `.ai-chat-panel__input-area|__input|__send`, the `__header|__title|__close` families of `.config-panel`,
  `.config-panel-modal`, `.config-modal`, `.flowdrop-settings-modal`, `.surface-overlay` and `.command-console`,
  and `.node-status-overlay__icon`. The `.node-status-overlay--{status}` modifiers are now
  `--{running,completed,waiting,failed,skipped}`, with the raw status in `data-execution-status`. New:
  `.steps-summary*`, `.fd-zoom-status__count`, `.node-status-overlay__pill|__outline|--compact`.

### Deprecated

- The `<html data-theme>` mirror: read the scheme from the editor's scope element instead. Removed in 3.0.
- `FormToggle.hideLabel`, `WorkflowEditor`'s `consoleOpen` / `onToggleConsole` / `consoleToggleLabel` (the
  console is driven by the instance's UI state, `ui.consoleOpen`), `ControlPanel.notice` and
  `NodeStatusOverlay`'s `size`, `position` and `showDetails` (and `NodeStatusConfig.showDetails`): accepted, no
  effect. Removed in 3.0.
- `ui.sidebarWidth`: use `ui.sidebarWidths.nodes`; still read as its fallback.
- Messages `chat.tools.reading` / `read` / `applied` (unused), `playground.logGroup`,
  `playground.executionConsole.header`, `readyTitle` and `readyText`; and the function form of
  `chat.tools.awaitingApproval` / `rejected` (now strings; both are accepted).
- `ExecutionLogs` in the `playground` barrel (not rendered by any surface).
- The `--fd-*-display` skin tokens (`node-icon-display`, `node-circle-display`,
  `sidebar-{search,header,card,flat}-display`, `navbar-{split,dropdown}-display`): use
  `FlowDropThemeConfig.display`, which wins over them. They keep working and go in 3.0.
- The standalone Playground, in favour of the editor's **Test mode**: `Playground`, `PlaygroundStudio`,
  `PlaygroundApp`, `PlaygroundModal` and the `mountPlayground`, `mountPlaygroundStudio`, `mountPlaygroundApp`
  and `unmountPlayground` entries. They keep working and warn once per page on the console when mounted. They
  are removed in 3.0. To migrate, embed the editor (`WorkflowEditor` / `mountFlowDropApp`) and use its Test mode.
- `data.executionInfo` on a node: read run status from `fd.playground.nodeStatusFor(id)`. Hosts that still
  write it keep working (the overlay falls back to it), but it is no longer saved, exported or kept across
  edits. `NodeOperationsHelper.applyExecutionInfo` is deprecated with it. Both go in 3.0.

### Removed

- The status bar under the canvas, the floating Console button, the Playground's "Ready to run" empty state and
  the resize splitter between its conversation and form, and the status badge's hover details panel.
- Messages `status.overlay.statusLabel`, `executionsLabel`, `lastRunLabel`, `durationLabel`, `errorLabel` and
  `historyLabel` (with the details panel). Overrides of them no longer type-check.

### Fixed

- An inline `theme.skin` on a named theme no longer drops that theme's dark palette (`resolveTheme`).
- A form field without a title shows a readable label instead of its raw schema key.
- Canvas nodes are named on the focusable wrapper (the inner `aria-label` was invalid ARIA), and the node
  configure gear is visible on selected and focused nodes and on touch, not on hover only. Its label is
  localisable (`nodes.configure`, `nodes.configureTool`, `nodes.configureIdea`).

## [2.11.0] - 2026-10-07

### Added

- Playground settings: a workflow's chat binding now lives in its own
  `playground` key instead of `turn` on interface entries. The binding says
  which interface input the chat message goes to, which input receives recent
  messages (and how many), which inputs receive the session and message IDs,
  which node output ports print as replies, and whether sub-workflows print
  their own replies. New types `WorkflowPlayground`, `PlaygroundChatBinding`,
  `PlaygroundReplyPort` and `PlaygroundChatSource` (from `core`), and from
  `playground`: `resolvePlaygroundChat` (the binding in effect and where it
  came from, `ResolvedPlaygroundChat`), `playgroundChatIssues` (what is wrong
  with a binding, `PlaygroundChatIssue`, `PlaygroundChatInputKey`) and
  `PlaygroundStore.chatBinding`. A server from FlowDrop
  2.7.0 on sends `playground: {chat, resolved, source}` with every workflow and
  saves `playground.chat` with it. `chat: null` means the workflow has no chat
  until somebody sets it up.
- The workflow settings surface gains a **Playground** tab beside Settings and
  Interface. It is shown only when the workflow carries Playground settings, so
  older backends never see it. It has Message goes to, History goes to (with a
  message count), Session and message IDs, Print as replies, and the
  sub-workflow switch. It also has a _Not set up_ state, a warning when a
  message input is bound but no reply is, and inline errors for an input that
  is no longer on the interface or a reply on a node or port that is gone. A
  workflow that still chats through interface `turn` marks gets a **Move them
  here** button: it writes the binding they declare and removes the marks in
  one undoable step. Until then the fields show what the marks set up, and the
  first edit moves them too, so a single change never switches the chat off
  and clearing every field really means no chat. A turn value this library
  does not know (from a newer server) stays on the interface. An invalid
  message count is refused with a reason instead of falling back to 10.
  Problems are worded through the message catalogue
  (`playgroundSettings.issues`); an issue's `message` stays English for logs
  and agents. Renaming an interface input renames it in the binding, and
  removing one unbinds it, in the same undo step. Emptying an input's id puts
  the old one back, since an input needs an id. A node swap moves replies to
  the new node's mapped output. A reply on an output that is not exposed on
  the canvas is listed like any other. When settings are stored but the
  interface still carries `turn` marks, the tab says they are ignored and
  offers **Remove them**; any edit in the tab removes them too, so clearing
  the binding (there, or by removing its last input on the interface) never
  falls back to them.
  Edits mark the workflow dirty and are saved with it.
- The Playground shows one line, _No chat yet…_, when the workflow's settings
  bind no chat. The form or the Run button still work. It shows _Nothing will
  reply here…_ when a message input is bound but no reply is. A stored binding
  that no longer binds anything (its inputs were removed) gets the _No chat
  yet…_ line too.

### Changed

- The Playground picks its input mode from the workflow's Playground settings,
  then from deprecated interface `turn` marks. `legacy` (guess from the nodes)
  is now used only for a workflow without a `playground` key, that is a server
  before FlowDrop 2.7.0 whose interface declares no `turn`. With the key
  present, a workflow that binds no message input gets a form or Run, never
  `legacy`. `resolvePlaygroundInputMode` and `interfaceFormEntries` take the
  settings as an optional second argument. Existing calls behave as before.
  While the chat comes from `turn` marks, an input marked with a `turn` value
  this library does not know (a newer server's) stays out of the form, as it
  did before.
- Save and export send `playground: {chat}` when the workflow has a
  `playground` key, and send nothing for it otherwise.
- `fd.workflow.batchUpdate` accepts `playground`, keyed on presence like
  `interface`.
- When the host passes a workflow without `interface` or `playground`, the
  Playground loads it and takes only the missing keys. A key the host passed
  is its live copy (the editor's, unsaved edits and all) and is never replaced
  by the saved one. Once a server has sent a workflow without `playground`
  (before FlowDrop 2.7.0), the Playground stops asking it for one for the rest
  of the page.
- The API spec's turn request no longer says a workflow with no chat binding
  still takes `content`: from FlowDrop 2.7.0 it is form-only, and nothing is
  guessed from its nodes.
- The mock backend checks `playground.chat` on save against the interface and
  nodes in the same save, with `playgroundChatIssues`, and stores the saved
  interface.
- **Host pages:** a skin's tokens no longer land on the host page's `:root`.
  Each editor scopes them to its own root (`data-fd-scope`), so two editors
  with different skins stop overwriting each other and the page around the
  editor gets no `--fd-*` variables. Aliases that follow a token the skin sets
  (`--fd-panel-bg` and the like) are redeclared in the scope, and overlays
  moved to `<body>` (config panel, surface overlay, WebMCP approval dialog)
  carry the scope along. Light/dark stays the page-wide `data-theme` on
  `<html>`. A host that styled its own page with a skin's `--fd-*` variables
  must set them itself.
- **Host pages:** `@flowdrop/flowdrop/styles` no longer resets the host page.
  `* { box-sizing: border-box }` and `p { margin: 0 }` now apply only inside
  FlowDrop's own roots (`.flowdrop-root`, the new `.flowdrop-scope` marker on
  each standalone component, `.flowdrop-portal`, `.svelte-flow`), at the same
  zero specificity as before. Host elements that relied on the leak need
  their own rule.
- Unmounting a Playground no longer calls `interruptService.stopPolling()`.
  That poller is page-wide and the library never starts it, so one
  playground closing stopped polling a host had started for the whole page.
  A host that starts it stops it.

### Deprecated

- `WorkflowInterfaceEntry.turn`, `WorkflowInterfaceTurn`,
  `WORKFLOW_INTERFACE_INPUT_TURNS` and `WORKFLOW_INTERFACE_OUTPUT_TURNS`. They
  will be removed in 3.0. A stored `turn` is still read, for a workflow without
  Playground settings, and still round-trips. For a workflow that carries
  Playground settings, the interface editor no longer offers the **Chat
  turn** selector: an entry that carries a `turn` shows it as a struck-through
  chip with a note and an **Open Playground settings** link. A workflow
  without a `playground` key (a server before FlowDrop 2.7.0) keeps the
  selector and the history limit field, since `turn` is the only way to set
  its chat up. `interface-turn-duplicate` and `interface-turn-direction` are
  worded as deprecation warnings that point at the Playground settings, and
  are no longer reported once settings are stored (the server ignores `turn`
  then).

### Fixed

- `@iconify/svelte` is a required peer dependency. It was marked optional, so
  npm and pnpm did not install it, yet almost every entry point imports it:
  a fresh install failed on the first import with "Failed to resolve import
  '@iconify/svelte'". Install it beside the library if your app does not
  have it.
- Every relative import in the package carries its file extension. Three in
  the skins (reached from `core`) and two in node components had none, which
  Node ESM and webpack refuse in a `"type": "module"` package. A new
  `prepack` check (`scripts/check-extensions.mjs`) keeps it that way. The
  workflow schema JSON is imported `with { type: 'json' }`.
- The `svelte` peer range says what the code needs: `^5.29.0` (the library
  uses attachments, and `@xyflow/svelte` already asks for 5.25). An older
  Svelte failed to compile the shipped components. `engines.node` is
  `>=20`, as `marked` and `dompurify` already require.
- Storybook stories and their mock modules are no longer in the tarball.
- Pipeline status no longer leaks after it unmounts. Its 5-second poll kept
  calling the API for the life of the page if the component went away while
  the pipeline was running. The logs sidebar left the host page's body
  unscrollable when it unmounted while open, and now restores the body's own
  `overflow` rather than clearing it. The editor's node execution-info load,
  scheduled with `requestIdleCallback`, was never cancelled (it was cleared
  with `clearTimeout`), so a quick pipeline switch still ran the stale load;
  it is now cancelled, and an unmounted editor drops a scheduled or
  in-flight load.
- A settings change (even the theme) no longer wipes the run status from the
  canvas. The editor rebuilt its nodes from the workflow store on every
  settings change, and the store carries no execution info, so the status
  badges vanished until the next poll. The editor now keeps the last loaded
  execution info and re-applies it on every rebuild; it drops it when the
  pipeline or workflow changes.
- Playgrounds on one page no longer stop each other. Live polling is now
  per FlowDrop instance (`fd.playgroundService`; the page-default instance
  keeps using the exported `playgroundService`, so existing calls still
  reach it). A second `mountPlayground` / `mountPlaygroundStudio` /
  `mountPlaygroundApp` without an `instanceId` gets its own isolated
  instance instead of sharing the default, and destroying it no longer
  resets or stops the first one. The first mount still owns the default
  instance, as before.
- The WebMCP approval dialog keeps the editor's skin. It mounts on `<body>`,
  outside the editor, so it showed the default colours for a skinned editor;
  it now carries the editor's skin scope (`FlowDropInstance.skinScope`, set by
  the editor while it is mounted). Step numbers from 10 on no longer hang
  outside the list: each number has its own column, sized to the widest. The
  dialog also sets its own margins, fonts and list style, so a host page's
  `h2`, `p`, `ol`, `li` and `label` rules no longer reshape it.

## [2.10.1] - 2026-10-07

### Fixed

- With `@xyflow/svelte` 1.6.6 or later, the context menu's Delete did nothing
  after the editor loaded a workflow (for example on mount in the Drupal
  module, or after dropping a workflow file on the canvas): the menu closed
  and the node stayed. The editor's other canvas helpers (fit view, zoom,
  pan, sidebar drop position, caption placement, edge refresh, port
  tracking) read the same stale state and were exposed to the same problem.
  They now live inside the canvas, so they always act on the one that is
  showing. The Delete key was never affected.

## [2.10.0] - 2026-10-07

### Added

- Interface entries take an optional `turn`: what the port is for in a chat
  turn. Inputs may be `message`, `history`, `session_id` or `message_id` (at
  most one input per value); outputs may be `reply` (any number). A `history`
  entry reads its window from `meta.limit` (default 10). The interface editor
  gains a **Chat turn** selector under "More options" that offers only the
  values valid for the entry's side, warns inline when another input already
  has the value, and adds a "Messages to include" field for `history`. The
  chosen turn shows on the collapsed card. "None" removes the key; a turn this
  editor does not know is listed as it is and round-trips untouched. New type
  `WorkflowInterfaceTurn` and constants `WORKFLOW_INTERFACE_INPUT_TURNS`,
  `WORKFLOW_INTERFACE_OUTPUT_TURNS` and `DEFAULT_HISTORY_TURN_LIMIT` from
  `core`. `validateWorkflowInterface` reports `interface-turn-duplicate` and
  `interface-turn-direction` (warnings). `WorkflowInterfaceEntry.turn` is typed
  `WorkflowInterfaceTurn | (string & {})`: a value from a newer server is a
  valid `turn` and round-trips; check it against the known values before indexing by it.
- Playground messages carry an `origin` (`user`, `workflow`, `engine`,
  `playground` or `interrupt`): which component posted the row. Rows posted by
  the engine, a console observer or the interrupt system get a small,
  muted origin badge; user and workflow rows, and rows from servers that do not
  send `origin`, get none. New types `PlaygroundMessageOrigin` and
  `ResolvedMessageDisplay`; `PlaygroundMessageDisplay` is now exported from
  `core` and `playground`.
- The message `display` hint accepts `default` (same as no hint) and `hidden`.
  Hidden rows are kept in the store but not rendered in the message stream or
  the execution logs panel. Hidden is not private: the row has reached the
  browser, so it hides noise, never secrets.
- Three or more adjacent log-layout rows in the message stream fold into a
  collapsible group ("n log lines"), open by default.
- Canvas context menu. Right-clicking a node opens a menu with Configure and
  Delete; right-clicking a multi-selection offers "Delete n nodes". Delete runs
  through the same path as the Delete key, so the confirm-delete setting
  applies, connected edges go with the node, and one undo restores both.
  Right-clicking an unselected node selects it first. The menu only opens in
  edit mode (read-only and locked editors keep the browser's own menu), is
  keyboard operable (arrow keys, Home/End, Enter, Escape), and closes on an
  outside click, zoom, pan or window blur. It is a popover in the top layer,
  so no canvas overflow or stacking context can clip or cover it.
- Shift+F10 and the Menu key open the context menu from the keyboard: on a
  focused node it opens that node's menu, elsewhere on the canvas it opens the
  canvas menu at the centre of the view.
- `contextMenu.items` mount option (and `contextMenu` prop on `App` and
  `WorkflowEditor`). It receives the built-in entries and the click context
  (`target`, `nodes`, grid-snapped flow `position`, `nodeTypes`, `actions`) and
  returns the final list, so a host can add, remove or reorder entries. If it
  throws or returns a non-array the built-in entries are used; an entry's `run`
  may be async, and its errors (thrown or rejected) are logged and never break the canvas.
  `actions.deleteNodes` returns a promise, so an async `run` can await the deletion
  (including the confirm prompt) before doing more. The `ContextMenuContext`,
  `ContextMenuEntry`, `ContextMenuActions`, `ContextMenuOptions` and
  `ContextMenuTarget` types are exported from `@flowdrop/flowdrop/editor`.
- `messages.contextMenu` strings (`menuLabel`, `configure`, `delete`,
  `deleteNodes`) so the menu can be translated.
- Caption node (`caption`): a short, high-contrast line of text (one or two
  lines) that names or marks nearby nodes, for anything a note would be too
  heavy for. It has no ports, no config panel and no status overlay, and its
  text is the node's label. The width follows the text, rounded up to the grid
  and kept between two grid steps (40px on the default grid) and 500px; the
  height is 40px for one line and 60px for two, and longer text is cut off with
  an ellipsis and shown in full as a tooltip. Right-click empty canvas and
  choose "Add caption" (shown when the editor's node types include a node type
  whose `type` is `caption`, or lists `caption` in `supportedTypes`; a backend
  without one gets no menu entry). The new caption opens for typing; Enter or
  clicking away saves, Escape cancels, and an empty or cancelled new caption is
  removed without an undo entry. To edit an existing caption, double-click it,
  press Enter on the focused node, or choose "Edit text" from its menu (which
  replaces Configure for captions). Newlines and pasted formatting are never
  stored, and saving an edit is one undo step ("Add caption" / "Edit caption").
  `CaptionNode` is exported from `@flowdrop/flowdrop/editor`.
- `--fd-caption-node-bg` and `--fd-caption-node-fg` (default to the theme's
  foreground and background, so the caption reads as inverted in light and dark)
  and `--fd-caption-node-max-width` (500px) tokens for the caption node.
- `editsInPlace` option on node component registrations (`NodeComponentRegistration`,
  `PluginNodeDefinition` and `registerCustom`): a node that sets it edits its
  text in place, so Enter on the focused node, a double-click and the node
  context menu's "Edit text" ask it to start typing instead of opening the
  config panel. `fd.nodes.editsInPlace(type)` reads it, and `fd.inlineEdit` is
  the channel: a component calls `register(id, start)` on mount (it gets back
  the unregister function), and `request(id)` calls that starter, or holds the
  request until the node registers.
- `messages.contextMenu.addCaption`, `editText`, `shortcutEnter` and
  `shortcutDelete` (the key hints beside an entry), and a `messages.nodes.caption`
  branch (`placeholder`, `editLabel`), so the caption's strings can be translated.

- The Playground reads its input from the workflow interface's turn ports.
  An input with `turn: message` gets the chat box (its content fills that
  port). Turn ports but no `message` input: the inputs without a turn render
  as a form (built from each entry's schema fragment and `dataType`) with a
  Run button, and the turn sends `inputs` and no content. Nothing to fill:
  Run alone. A workflow with a `message` port and other inputs gets the chat
  box with the form above it. Turn-filled ports (`history`, `session_id`,
  `message_id`, and any turn value a newer server adds) never appear in the
  form. A workflow whose interface declares no `turn` at all, and every
  server that predates turn ports, keeps the previous behaviour exactly.
  `showChatInput: false` still hides the chat box; it cannot add one to a
  workflow without a `message` port, and `predefinedMessage` is ignored
  there, because its server refuses message content. Blank required inputs
  are refused before the request; a server refusal (such as the 400 for
  content sent to a form-only workflow) is shown with the server's message
  and leaves Run usable. When the host passes no workflow, or one without an
  `interface` key, the Playground loads it through `workflows.get`; a failure
  keeps the previous behaviour. New: `resolvePlaygroundInputMode()`,
  `interfaceFormEntries()`, `interfaceFormSchema()` and type
  `PlaygroundInputMode` (`playground`; the type also from `core`); store
  getters `fd.playground.inputMode` and `fd.playground.interfaceFormEntries`;
  `messages.playground.inputForm` (`title`, `missingRequired`). The form's
  values and what a turn would send now live in the store:
  `fd.playground.formValues` / `setFormValues()`, and `fd.playground.turnInputs`
  (the inputs, or the required ones still missing, so a Run control can open the
  form instead of failing); new pure `collectInterfaceInputs()` and type
  `InterfaceInputsResult` (`playground`). `fd.playground.lastTurn` /
  `setLastTurn()` hold the sessions door's answer for the turn just taken.
  Run works again for every turn of a session: the one gate any Run control
  reads is `fd.playground.canRun` (not executing, no turn request in flight,
  and not waiting for the legacy `enableRun` message), with `turnPending`,
  `runLocked`, `setTurnPending()`, `lockRunUntilEnabled()` and
  `releaseRunLock()` behind it. `ChatInput` and `ControlPanel` take
  `awaitEnableRun` (default `true`, the old protocol: a Run click locks Run
  until a message with `enableRun` metadata arrives); the Playground turns it
  off for turn-port workflows, whose server never sends it.
- Optional `sessions` endpoint group: one session's own HTTP surface
  (`get`, `delete`, `messages`, `turn`, `stop`, optional `reset`), served by
  FlowDrop Drupal under `/api/flowdrop/sessions/{sessionId}/…` from the
  release that ships it. When a host configures the group, every per-session
  call goes there; when it does not, the calls stay on the matching
  `playground` keys, so nothing changes against servers that predate it.
  Listing and creating sessions for a workflow stay on `playground`. The
  group is not in `defaultEndpointConfig` (hosts merge groups over the
  defaults, so a default would move every host to paths its server may not
  serve); hosts opt in with the new `sessionsEndpoints` constant. New
  `resolveSessionEndpoint()` and types `SessionEndpointKey`,
  `ResolvedSessionEndpoint`. `/reset` is offered when the winning group has
  a reset path.
- `PlaygroundService.sendTurn(config, sessionId, {content?, inputs?})` takes
  a turn through whichever door is configured and returns the answer tagged:
  `{kind: 'message', message}` from `playground.sendMessage`,
  `{kind: 'turn', result}` from `sessions.turn` (new type
  `PlaygroundTurnResult`; `PlaygroundTurnResponse`). The Playground uses it.
  `PlaygroundMessageRequest.content` is optional (a form-only workflow takes
  `inputs` alone). Which kind comes back follows the endpoint group the
  request went to, not the shape of the payload. OpenAPI documents the `/sessions/{sessionId}` paths and
  the turn result.

### Upgrade notes

Type-only changes. Nothing changes at runtime, but TypeScript code can stop
compiling:

- `PlaygroundMessageDisplay` gained `'default'` and `'hidden'`. An exhaustive
  `switch` over it (with a `never` check) must handle both.
- `PlaygroundStoreActions` gained `setTurnPending`, `lockRunUntilEnabled`,
  `releaseRunLock`, `setFormValues` and `setLastTurn`. Code that implements the
  interface itself, such as a hand-written mock, must add them.
- `PlaygroundMessageRequest.content` is now optional (see Added), so code that
  reads it as a `string` must handle `undefined`.

### Deprecated

- `PlaygroundService.sendMessage()`: use `sendTurn()`. It throws when the
  configured door answers with a turn result instead of a message row.

### Fixed

- The Playground read its translated strings with `m()` inside event
  handlers, which throws outside component initialisation: slash commands,
  a refused launch from Run, and Run's fallback message failed with
  `lifecycle_outside_component`. The strings are now read through a getter
  taken at init.
- `describe_type`, `get_config` and `set_config` now see the allowed values of a
  config key declared as a `oneOf` (or `anyOf`) of `{ const, title }`, the
  shape the form already renders as a select (#41). The values are reported as
  `enum`, with the titles in a new optional `enumTitles` map on
  `ConfigKeyDescription`; a value outside them gets the same `allowedValues`
  warning as an `enum` violation, and `CONFIG_VALIDATION_ERROR` in strict mode.
  `enum` wins when both are present; a `oneOf` of sub-schemas is ignored.
- `layout auto` no longer collapses a workflow into one column when a node
  with no edges (a note) comes first in the node list: the start node is the
  first node with no incoming and at least one outgoing edge (#45). A workflow
  without any such node lays out as before.
- Legacy Run (`awaitEnableRun`) no longer stays locked when `predefinedMessage`
  is a slash command such as `/help`: the command runs without taking a turn,
  so no `enableRun` message ever arrived to unlock Run. The lock is released
  once the command has been sent.

## [2.9.0] - 2026-10-04

### Fixed

- Autocomplete config fields (`format: 'autocomplete'` with `autocomplete.url`)
  render as autocompletes again in the node config panel and `SchemaForm`.
  They had been plain text boxes since 2.0.0-beta.2, when both moved to
  `FormFieldLight`, which had no built-in fallback; a registered override on
  `fd.fields` still wins.
- `readOnly: true` on a config field now disables it in the node config panel
  and `SchemaForm`. `FormFieldLight` never passed `disabled` on, so read-only
  fields were editable; it now reaches every built-in field, the textarea
  fallback for an unregistered editor, and registered components (as the
  `disabled` prop). Hosts that marked fields `readOnly` but relied on editing
  them will find them locked.
- Number fields honour `step` in the node config panel and `SchemaForm`.
- An `object` field whose `format` the form does not render itself (anything
  but `hidden`, `autocomplete` and `ports`) gets the JSON editor. It used to
  fall through to a text field that showed `[object Object]` and saved a string
  over the object on the first keystroke.
- The markdown and template editors accept a value that is not a string:
  `null` shows an empty editor and a number its text, where a number used to
  throw from CodeMirror (`(config.doc || "").split is not a function`).
  `FormFieldFull` used to coerce the value before handing it over; it now
  reaches the editors as stored, as it always did in the config panel.

### Changed

- **`FormFieldFull`** (`@flowdrop/flowdrop/form/full`) and `FormField`
  (`@flowdrop/flowdrop/form`) now render through one internal field factory;
  `FormFieldFull` only adds the bundled code, markdown and template editors.
  They used to be two copies of the factory, and the copies had drifted, which
  is how the autocomplete and `readOnly` bugs above shipped. One behaviour
  difference for `FormFieldFull` users: a component registered on `fd.fields`
  now wins for every field, as it always did for `FormField`, where before
  `FormFieldFull` consulted the registry only for autocomplete fields. Neither
  component gained or lost a prop; their props type, `FormFieldFactoryProps`,
  now also lists `node`, `nodes`, `edges`, `workflowId` and `authProvider`,
  which both always accepted.

## [2.8.0] - 2026-09-10

### Added

- **The AI Assistant panel is now a tool-calling agent, and it shares one execution path with browser agents.** Until now the panel was a single-shot text generator: one reply holding a ```flowdrop block, then a click to apply, with the whole node-type catalogue re-sent on every message and no way to ask before acting, save, run, or watch a run. In the new **tools mode** (behaviour setting **`chatMode: 'tools'`**, the default) a user message is one _turn_: the panel sends its tool catalogue with the message, the server answers with tool calls, the panel runs them and posts the results, and the loop continues until the assistant answers in text. The tools are the editor's WebMCP editor tools — `describe_type`, `search_types`, `batch`, `save`, `run`, `run_status`and the rest — run through the **same runtime the WebMCP registration uses**: same argument validation, same layout opt-out, same approval dialog (reads run unasked; document changes ask once per round with the batch summary;`save`and`run` always ask), same one-transaction-one-undo-step, same teaching errors. The transcript shows each call as a compact status line — reading, waiting for approval, applied with the dialog's own summary, rejected, failed — and a rejection is a result the model reads, not the end of the turn.
  - **Protocol.** The first request of a turn is a `ChatTurnRequest` — the existing `ChatRequest` plus `tools: ChatToolDefinition[]` (`{name, description, input_schema, readOnly}`, bare verbs, no prefix). The server answers a `ChatTurnResponse` (`turnId`, `toolCalls?: [{id, name, args}]`, `content?`, `done`). Tool results go to a new endpoint, **`chat.toolResults`** (`POST /workflows/{id}/chat/turns/{turnId}/tool-results`, body `{results: [{toolCallId, content, isError?}]}`), via **`chatService.sendToolResults()`**. The endpoint is optional in `EndpointConfig`; the default preset carries it.
  - **Graceful with an older backend.** A server that ignores `tools` and answers a plain `ChatResponse` (no `turnId`) puts the panel into the text mode for the rest of the session, with one notice in the transcript. **`chatMode: 'dsl'`** selects the text mode outright; it is deprecated and will be removed one minor after tools mode ships in fddo, together with `chatAutoRetry` and the panel's use of `CommandPreview`.
  - **fdnpm owns the catalogue.** `toToolDefinitions(runtime)` (new, `@flowdrop/flowdrop/chat`) projects the runtime's descriptors; the server holds no copy of the schemas. Measured 2026-09-09: 13.3 kB with all 25 tools, 10.7 kB without `view` and the host tools; `catalogueBytes()` is exported for hosts that want to check.
  - **One gate per editor.** Whichever agent surface comes first — the WebMCP registration or the panel — creates the approval gate and publishes it as **`instance.approvalGate`**; the other reuses it. One "don't ask again for edits" covers both surfaces, and two dialogs never stack. The dialog still says who is asking: `GateRequest` gained **`title`**, `ToolRuntimeOptions` gained **`dialogTitle(editorName)`**, and the panel passes its own wording through them. `ToolPreview` now reports what `runTool` will actually do — `commands` after the layout opt-out, the **`skipped`** layout commands, and **`asks`**, true only when the call will wait on the gate (not under `approval: 'auto'`, not once edits are pre-approved, always for `save` and `run`); the transcript's "waiting for your approval" line comes from `asks`. A server that continues a turn (`done: false`) with no tool calls is reported as an `aborted` outcome, not rendered as an empty reply. `summarizeCommands` moved to the descriptors module (still exported from `@flowdrop/flowdrop/webmcp`); `WebMCPConfirm` takes `title` instead of `editorName`.
  - **Host hooks reach the panel.** `mountFlowDropApp` now publishes its `onSave` (its own Save) and the `onRun`/`onRunStatus` hooks on the instance as **`instance.host`** (`HostHooksStore`), whether or not WebMCP is on, so the assistant persists and runs exactly the way a browser agent does — and exactly the way clicking Save does. A new mount option **`host: { onSave?, onRun?, onRunStatus? }`** carries them; hooks given inside the `webmcp` option take precedence and, the other way round, `webmcp: true` now picks up the `host` hooks, so a Drupal host passes them once and both surfaces share them. Svelte hosts set `instance.host.set({...})` themselves.
- **`createToolRuntime()`** (new, `@flowdrop/flowdrop/webmcp`) — the execution body behind every WebMCP tool, extracted from the registration as one `runTool(name, input): Promise<ToolResult>` over editor tools and host tools alike, plus `preview(name, input)` (what a call would do), `descriptors`, `hostTools`, `gate`, `dispose()`. `attachWebMCP` is now registration only and behaves identically. Also exported: `buildHostToolDescriptors(hooks)`, `createApprovalGate`, `summarizeCommands`, `GateBusyError`, and the types `ToolRuntime`, `ToolRuntimeOptions`, `ToolPreview`, `HostHooks`, `HostToolDescriptor`, `ApprovalGate`, `GateRequest`, `CreateGateOptions`. An unknown tool name answers `UNKNOWN_TOOL` with the names it has.
- **`runTurn(request, deps)`** (new, `@flowdrop/flowdrop/chat`) — the turn driver, free of Svelte and the DOM: `send` → for each call `runTool` → `sendToolResults` → until `done`, emitting `TurnEvent`s (`reading`, `awaiting-approval`, `applied`, `rejected`, `failed`, `round-complete`, `final`) and returning a `TurnOutcome` (`final` | `legacy` | `aborted`). A client-side `maxRounds` (default 32) backstops the server's own bound. With `parseOutcome`, `toolResultText` and the types `TurnDriverDeps`, `TurnEvent`, `TurnOutcome`, `ToolOutcome`.
- **New chat types** in `@flowdrop/flowdrop/chat`: `ChatToolDefinition`, `ChatToolCall`, `ChatToolResult`, `ChatToolResultsRequest`, `ChatTurnRequest`, `ChatTurnResponse`. New strings under `defaultMessages.chat.tools` (`reading`, `read`, `awaitingApproval`, `applied`, `rejected`, `failed`, `rounds`, `legacyFallback`, `aborted`, and `confirmTitle` — the approval dialog says the assistant is asking, not a browser agent). The Settings panel gained "AI Assistant Mode". The MSW mock backend scripts one round of reads for a tool-calling turn so the dev pages exercise the mode.

- **API refusals arrive with their reasons.** `ApiError.details` holds the server's reasons behind `message` — for a fddo validation failure the `details[].message` strings, for a 403 the permission the user lacks. Error toasts render them as a list under the headline, the WebMCP `save` tool relays them to the agent, and the exported `ToastOptions.details` / `ToastOptions.id` let a host do the same. New exports: `parseApiErrorBody`, `errorDetails`.
- **Hosts can hide the Command Console and the AI Assistant.** Two new feature flags, **`features.console`** and **`features.assistant`** (both default `true`), drop the matching tab from the console / AI Assistant group wherever it is hosted (sidebar, bottom panel, modal). With one tab left the strip collapses to a plain panel; with both off the canvas toggle button and its backtick shortcut disappear too. Independent of the flag, the AI Assistant tab is now offered only when the endpoint configuration carries a `chat` group — before, a host without a chat backend still got the tab with a dead "requires backend configuration" notice. Browser agents (WebMCP) are unaffected either way; they drive the tool runtime, not the panel.
- **Tools mode reports a failed turn deterministically, instead of trusting the model's closing prose.** A `batch` call that fails and rolls back no longer lets the assistant's final text claim success unchallenged: `runTurn`'s final `TurnOutcome` and `'final'` `TurnEvent` now carry `failed`/`rejected` counts over the whole turn, and the panel shows a warning under the reply (`defaultMessages.chat.tools.failedSummary`) whenever `failed > 0`.
- **Interim model text now shows up in the trace.** A non-final `ChatTurnResponse` can carry `content` alongside `toolCalls` — text the model wrote next to its calls, e.g. "this node has no url input port". The driver emits it as a new `'note'` `TurnEvent`, and the panel renders it as an italic note line in the tool trace.
- New tool-line status `'note'` and `DisplayMessage.warning` in `AIChatPanel.svelte`.

- **`ApprovalGate.asks`** — whether the gate can ask at all (`false` under `approval: 'auto'`). `ToolPreview.asks` reads it, so the transcript's "waiting for your approval" line is honest for a shared gate too: before, a runtime given another surface's gate assumed it asked.

### Fixed

- **The AI Assistant panel no longer clears an approval gate it did not publish.** Closing the console after a tools-mode message used to null `instance.approvalGate` even when the WebMCP registration had published it, so the next panel built a second gate — one "don't ask again" per surface, and two dialogs could stack. The panel now clears only the gate it created. A turn still in flight when the panel unmounts keeps its runtime until the turn ends instead of answering `DETACHED` to the model for the rest of the round, and the transcript scrolls as tool lines and the reply grow.

### Changed

- **Error and warning toasts stay until dismissed.** `TOAST_DURATION.ERROR` and `TOAST_DURATION.WARNING` are now `Infinity`; both toasts carry a close button, and a toast with the same text replaces the one already showing instead of stacking. This is a policy change for the exported `showWarning`: the editor treats a warning as something the user should act on, not a "done, by the way". A caller that wants an informational warning passes a finite `duration`. Warnings also wear their own icon and colour instead of the error's.
- **The API client retries only what can change.** Network failures, 408, 429 and 5xx are retried; every other 4xx is a refusal and is thrown at once. A stale save used to send three PUTs and get three 409s.
- **The WebMCP approval dialog now looks like the rest of the editor.** `WebMCPConfirm` follows the Settings modal shell — blurred backdrop, header / body / footer on the `xl` spacing rhythm, an `lg` title, the command list as a bordered card, a 16px checkbox, an enter animation, a bottom-sheet layout under 640px — and its buttons compose on `.flowdrop-btn` (`--primary` / `--outline`) instead of one-off styles. Test ids are unchanged.

## [2.7.0] - 2026-09-09

### Added

- **A browser agent can now _finish_ a workflow, not just edit one.** Building a four-node fetch-and-convert flow through the 2.6.0 tools showed the gaps: an agent could not learn a node type's ports or config without adding a node first, could not tell whether the result was valid, and could not run it. The editor-tool set closes them, on one rule — **the tools read only what the editor has already fetched** (the node type catalog and the open workflow); no new endpoints, no per-tool round trips.
  - **`describe_type`** (new command and tool, read-only) describes a node type before it is used: input and output ports with data type and required flag, every config key with type, enum, default and description, and — when the host publishes them — the **confirmation policy** (`ask` means a run pauses for a person at this node), what the user may do with it (`can`) and host-written guidance (`agent`). Three new optional fields on `NodeMetadata` carry those: `confirmation`, `can`, `agent`; the library passes them through verbatim.
  - **`search_types { query }`** (new command and tool, read-only) finds node types by a case-insensitive substring of id, name, description or tags; a blank query is refused with `EMPTY_QUERY` (new `CommandErrorCode`) instead of returning the catalog. **`list_types` rows now carry `description` and `tags`.** The text DSL gained `describe <type>` and `search <text>` to match, and the command console formats both.
  - **`get_config` returns the schema next to the value**, and its `key` is optional: without one it answers every current value under `values` and the whole config schema. `get <nodeId>` works in the DSL too. The result is one of two shapes — `GetConfigKeyResultData` (`key`, `value`, `schema?`) or `GetConfigAllResultData` (`values`, `schema[]`) — narrow on `'key' in data`.
  - **Errors teach.** A failure names the valid alternatives instead of stopping at "not found": an unknown node lists the workflow's nodes (or says to `add_node` first on an empty canvas); an unknown type names near misses and points at `list_types`; an unknown port lists the node's ports on both sides; a missing edge lists the edges leaving that node; an unknown config key lists the keys. Lists are capped at 15. `set_config` on a key the schema does not declare is still stored (hosts keep config open) but now carries an **`unknown_key` warning** with the declared keys — fatal only under `strict`.
  - **Tool descriptions carry the call order.** `add_node`, `set_config`, `swap_node` and `batch` — the tools that take a type or a config key — end with "call `describe_type` before adding or configuring a type you have not seen; group several changes in one `batch`; `save` when done", and examples use type ids that exist (`http_request`, not `llm_node`).
  - **`run` and `run_status`** tools, behind two new host hooks on `attachWebMCP` and the `webmcp` mount option: **`onRun(inputs) → Promise<HostEnvelope<RunStarted>>`** and **`onRunStatus(runId) → Promise<HostEnvelope<RunStatus>>`**. `run` is gated like `save` and flagged consequential; `run_status` is a read. A paused run is relayed as **`code: 'PENDING'`** with the node id and message it waits on — a person must act in the editor; no tool answers an interrupt, on purpose. `run_status` is registered only when both hooks are given; neither tool exists without its hook.
  - **One result envelope for host hooks.** `onSave`, `onRun` and `onRunStatus` may answer `{ ok, code?, message?, data?, can? }` (`HostEnvelope`), with the codes `FORBIDDEN`, `UNAVAILABLE`, `NEEDS_APPROVAL`, `INVALID`, `CONFLICT`, `PENDING`, `NOT_FOUND` — aligned with fddo's API-8 `error_code` vocabulary where the two meet. The tool relays `code`, `message`, `data` and `can` untouched. `onSave` may still resolve to nothing (saved) or throw (`SAVE_FAILED`); a thrown error that is a 409 or carries `errorData.error_code === 'CONFLICT'` is relayed as **`CONFLICT`** with a reload hint.
  - **The server stays the authority; the client pre-empts.** A workflow payload may now carry **`can: { save, run, … }`** and a **`revision`** (two new optional fields on `Workflow`). `save` and `run` answer `FORBIDDEN` before opening a dialog when `can` says no; when the host says nothing, the server decides. The save path sends the loaded `revision` back so a server that checks it can refuse a stale write, and takes the new `revision`/`can` from the response (`instance.workflow.acknowledgeServer()` — bookkeeping only, no history entry, no dirty flag).
  - **The confirm dialog summarises a batch** — "4 changes — adds 2 nodes, connects 1 edge, sets 1 config key." — above the line list, and offers **"Apply further edits from any agent on this page without asking, until this page is closed"** — worded as what it does: the gate cannot tell one agent from another, so once ticked every caller on the page is covered. Ticked (and approved), later _edits_ run without the dialog; `save` and `run` always ask and never offer the box. Off with **`rememberEdits: false`**. Nine new strings under `defaultMessages.webmcp` (`runLine`, `runHint`, `summary*`, `batchSummary`, `rememberEdits`); Tab now cycles Apply → Reject → checkbox.
- **A browser agent can now save.** Feedback from the first WebMCP release: the first batch of nodes an agent added vanished on reload because nothing had persisted them — `flowdrop_add_node` and friends change the in-memory workflow, but only the editor's own Save button wrote it to the server. There is now a **`flowdrop_save`** tool: registered whenever `attachWebMCP` is given an **`onSave: () => Promise<void>`**, and automatically on the `mountFlowDropApp` path, where it defaults to the mount's own Save unless the host supplies its own `onSave`. Like any change, it asks — a save cannot be undone from the editor — and its `annotations` carry the new **`consequentialHint: true`** (added to the WebMCP spec 2026-09-03: "executing the tool will result in consequential actions that are significant, real-world, or non-reversible"). Approval callbacks (`WebMCPApproval` functions) now receive a second argument, `(commands, { tool })` — additive, existing one-argument callbacks keep working; for `save` the `commands` array is empty and `request.tool === 'save'`.
- **A bridge to desktop MCP clients, for browsers without the origin trial** (`installBridgedModelContext`, `createBridgedModelContext` in `@flowdrop/flowdrop/webmcp`). Presents the same `modelContext` surface over a page-side relay widget of the [`@jason.today/webmcp`](https://github.com/jasonjmcghee/webmcp) shape (`registerTool(name, description, inputSchema, execute)`), so Claude Code, Claude Desktop or Cursor can call the editor tools through a localhost MCP server the user runs and authorises with a token. Install it before the editor mounts; it is a no-op when a real runtime exists. The widget cannot unregister a tool, so after the editor is destroyed its tools answer a structured `UNAVAILABLE` until the page unloads. The relay's server times a tool call out after 30 seconds — a confirm dialog left open longer returns a timeout to the agent while the dialog stays up. The gate, `can` and the server's permissions apply unchanged; hosts should make the bridge an explicit opt-in.
- **New exported types** from `@flowdrop/flowdrop/core` and `/commands`: `DescribeTypeCommand`, `SearchTypesCommand`, `TypeSummary`, `PortDescription`, `ConfigKeyDescription`, `DescribeTypeResultData`, `SearchTypesResultData`, `GetConfigKeyResultData`, `GetConfigAllResultData`; from `/webmcp`: `HostCode`, `HostEnvelope`, `RunStarted`, `RunPending`, `RunStatus`, `WebMCPApprovalRequest`, `WebMCPWidgetLike`, `BridgedModelContext`. `NodeMetadata` gained `confirmation`, `can`, `agent` (`NodeConfirmation`, `NodeAgentGuidance`); `Workflow` gained `can`, `revision`.

### Fixed

- **`mountFlowDropApp(...).save()` and `globalSaveWorkflow()` resolve `true` when the workflow was written and `false` when nothing was saved** (no workflow, or `onBeforeSave` cancelled). Before, both resolved to nothing either way, and the mount path's default `save` tool reported "Workflow saved" on a cancelled save. It now answers `{ ok: false, code: 'UNAVAILABLE' }`. Widening `void` to `boolean` is additive for callers.
- **The WebMCP confirm dialog no longer renders in the browser's serif fallback on Drupal.** The dialog mounts on `document.body`, outside the editor, and used `font-family: inherit` — on admin themes that scope their font to a wrapper, that is Times. It now uses a new public token **`--fd-font-sans`** (a system-ui stack), with an explicit size and line-height, so it reads like the editor wherever it is mounted. Hosts can override the token at `:root`.
- **`set_config` no longer warns "Expected type 'string,boolean' but got 'string'"** when a node config property declares several JSON Schema types; the warning now reads `Expected type 'string' or 'boolean' but got 'number'` and fires only when the value matches none of them.

## [2.6.0] - 2026-09-03

### Added

- **The editor's commands are now WebMCP editor tools.** A browser-resident agent — Chrome 149+ and Edge 150+ behind the WebMCP origin trial, Brave Leo, ChatGPT Desktop — can discover the open editor's tools on the page and drive it: `flowdrop_list_types`, `flowdrop_add_node`, `flowdrop_connect`, `flowdrop_set_config`, `flowdrop_info`, `flowdrop_undo`, a `flowdrop_batch` that runs several as one transaction, and the rest of the command layer; one tool per command, each with a JSON Schema derived from the `Command` union, so the agent gets structured errors and argument completion rather than a text grammar to guess at. New subpath **`@flowdrop/flowdrop/webmcp`**: `attachWebMCP(instance, { nodeTypes, … })` for Svelte hosts, and a **`webmcp: true | WebMCPMountOptions`** option on `mountFlowDropApp` for vanilla and Drupal hosts, which loads the adapter on demand so the core entry is unchanged. No-op in a browser without the API.
  - **These are tools for editing a workflow in the browser.** They are unrelated to the tools a running workflow hands to an LLM node; the docs call them _editor tools_ and nothing else.
  - **Reads run; changes ask.** Classification is the chat panel's `isMutatingCommand`, unchanged. A mutating call opens a confirm dialog inside the page listing exactly what will run, and nothing touches the workflow until the person at the keyboard clicks Apply. `approval: 'auto'` turns that off for hosts that already trust every agent on the page; `approval: (commands) => Promise<boolean>` plugs in your own gate. While one decision is pending a second mutating call is refused with `BUSY` — dialogs never stack. This matters because WebMCP's permission model is about which origins may _see_ tools, not whether a given call may change the user's document: any agent or extension on the page can call them.
  - **Every call is one transaction and one undo step**, like an approved chat batch; a batch whose third command fails leaves the workflow exactly as it was and says so. The layout opt-out (`chatAllowLayoutChanges`) is honoured with the chat panel's wording — same setting, no new one.
  - **`clear` is never exposed.** An agent can delete nodes one at a time and each deletion is gated. `help` is not exposed either; the schemas are the help. A test asserts every literal in the `Command` union is either mapped or on that exclusion list, so the next DSL verb cannot slip through unclassified.
  - **Two editors on one page** need distinct `prefix`es; the second `attachWebMCP` with the same prefix throws rather than silently shadowing. Every tool description carries the workflow's name so an agent facing two editors can tell them apart.
  - **`view` needs a host.** The `flowdrop_view` tool (select node, open config, zoom, pan) is registered only when `onUIAction` is supplied, because the mount path has no handler for it; the `webmcp` mount option therefore registers everything except `view`.
  - The spec is an origin trial and has changed shape once already. The adapter probes `document.modelContext` and, structurally, the earlier `navigator.modelContext`; registers under an `AbortSignal` (the spec's only removal path) and also calls `unregisterTool` where a pre-spec runtime has one; and touches the runtime from one file. `createFakeModelContext()` is exported for hosts' own tests — CI has no browser agent, and neither does the storybook, which drives the tools from a fake-agent side panel instead.
  - **A `view` call does not ask.** Selecting a node, opening its config panel, and moving the canvas viewport change what the editor shows and nothing in the workflow — there is nothing to undo — so they run without the dialog even under `approval: 'confirm'`. The classifier gained a third class for this, `isViewCommand()` and `VIEW_COMMAND_TYPES` in `@flowdrop/flowdrop/chat`; `isMutatingCommand()` is unchanged, so the AI Assistant panel still treats them as click-to-apply. `undo` and `redo` change the document and still ask. A batch that mixes view and change items asks once, for the whole batch, and lists every line.
  - **`handle.tools` lists what the runtime accepted.** Registration is asynchronous in the spec, so the handle gained **`ready: Promise<void>`**, which resolves once every registration has settled; a tool the runtime refuses is warned about once through the library logger and never appears in `tools`. Hosts that only read `app.webmcp?.tools` after the fact need not care.
  - **The `webmcp` mount option costs no request and no time.** `mountFlowDropApp` resolves as before; the adapter attaches in the background once the workflow is loaded and reads node types from the instance rather than fetching them a second time. `app.webmcp` is therefore `undefined` for a moment after mount even when the browser has the API. The **`nodeTypes` option of `attachWebMCP` is now optional** and defaults to the instance's list.
  - **The confirm dialog is translatable.** Its four strings live under a new **`webmcp`** group in `defaultMessages` (`confirmTitle`, `confirmCount`, `reject`, `apply`); `attachWebMCP` and the `webmcp` mount option take a `messages` override in the same shape as the `messages` prop. The dialog also keeps focus inside itself — Tab moves between Reject and Apply, Escape rejects — instead of listening on the window.
  - Every tool description names the workflow, so attachment waits until the workflow is loaded; the name is the one at attach time and a later rename is not re-registered.
- **`instance.onDestroy(fn)`** registers a callback for when a `FlowDropInstance` is destroyed and returns an unsubscribe. The WebMCP adapter uses it to detach itself; a host integration that binds to an instance can hook its own teardown there instead of wrapping `destroy`.
- **`instance.nodeTypes`** holds the node types the editor currently knows — what `App` fetched or was given, merged with the format-provided nodes — as a small store with `current` and `set()`. Anything outside the component tree that needs the list reads it here instead of fetching again.

- **"Add input" / "Add output" in the workflow interface editor opens an inline composer instead of dropping in a blank row.** A clearly separate two-step draft form asks first whether the new entry should bind to an existing port. _Yes_ opens a custom port picker: ports nothing is using yet are listed first under **Available**, then the ones that already have an edge or are already published, each row showing the port's type, `node › port`, description and a **Connected** / **Published as …** / **Required** badge — the metadata a native select cannot show — with a search box and full keyboard support (arrows, Home/End, Enter to add, Escape to close). Picking a port adds an entry pulled from it: bound, with name, type, description, required and default copied and the id seeded from the port's own id (suffixed if taken). _No_ adds an empty, unbound entry exactly as before. Two new pure helpers in `utils/workflowInterface`, `rankBindablePorts()` and `entryFromBindablePort()`, back the picker. Each row wears the same two chips a port row wears on the canvas — the shape symbol in the lane's colour and the outlined lane-name chip — so a candidate is recognisable as the port it points at, and the fixed-width symbol keeps the rows aligned. The editor takes an optional `checker` prop (`fd.portCompatibility`) for this, defaulting to a checker over the built-in port config.
- **An existing entry's "Bound port" is the same picker.** The native select and the separate "bound port, said back" line are one control now: a select-shaped button showing the bound port the way the canvas shows it — shape symbol, `node › port`, lane chip — that unfolds the same searchable, grouped listbox the composer uses, with the entry's own port marked **Current** and an **Unbind** action beside Cancel. A click binds and folds the picker away; a dangling binding shows its raw `node › port` ids in red. **Pull from port** moved into _More options_, the fields it fills. The listbox itself is a new component, `BindablePortListbox`, and `bindablePortKey()` in `utils/workflowInterface` is the key both callers compare bindings by.

### Changed

- **Each side of the interface ends in its insertion slot.** The **Add input** / **Add output** action left the section header for a dashed, full-width slot after the last entry — where the new entry will land — and the composer opens in that slot's place, so the draft sits exactly where the entry it becomes will sit. An empty side is now just its slot; the "No inputs declared yet." / "No outputs declared yet." placeholders are gone, and their message keys `workflowInterface.noInputs` / `noOutputs` with them. The `.wf-interface__add` class now names the slot, and `.wf-interface__empty` no longer exists.
- **The entry health dot is gone.** The small coloured circle beside each interface entry said what the card already says: a bad binding gets the card's error border and a sentence under the field or in the footer, and an entry that is fine says nothing — neutral is the good state. `.wf-interface__dot` no longer exists.
- **The workflow interface editor now looks like the rest of the settings panel.** Entries are cards on the panel's card surface, using the shared `Input`, `Select`, `Button` and `IconButton` controls and the settings form's label voice, so the Interface tab no longer reads as a foreign screen next to the Settings tab. A bound entry says its target back as a type chip and `node › port` line with the pull action beside it; the entry health dot has a soft halo; status messages are tinted callouts instead of bare coloured text; the empty state is a quiet dashed placeholder; section titles carry an inputs/outputs glyph and an entry count. Markup, message strings and the `wf-interface__*` class names are unchanged, so existing overrides and tests keep working.
- **A `tool` input can now be published in the workflow interface.** The binding picker in the interface editor offers a consumer node's `tool`-typed input (a ToolBox's or LLM node's `tools`) alongside data ports, so a parent workflow can hand its tools to a sub-workflow through the child's declared contract instead of the child carrying its own copy of every tool node. Tools are a typed argument of a workflow's execution (fddo DF9); the server decides what binding them means. `trigger` ports, the `loop_back` port and `tool` _outputs_ remain intra-graph control flow and stay out of the picker.
- **Small buttons are 28px.** `.flowdrop-btn--sm` was 32px tall while `IconButton`'s `sm` was 28px, so the two could not share a row without the caller overriding one of them; the interface editor had grown three such overrides. `.flowdrop-btn--sm` now sizes from the same token (`--fd-size-icon-btn`) with no block padding, and the overrides are gone. **Every `size="sm"` button in the library is 4px shorter** — the settings panel, the interface tab, the chat panel and the toolbar all use it.

- **Unit tests resolve Svelte's client build.** `vite.config.ts` sets `resolve.conditions: ['browser']` under Vitest, as the Svelte testing docs recommend; without it `mount()` resolved to the server build and threw `lifecycle_function_unavailable`. Existing suites are unaffected (1716 tests, all green); it is listed because it changes what a new component test can do.

## [2.5.0] - 2026-08-23

### Changed

- **Six port lanes change colour, and two hues become reserved.** The lane palette had grown by accretion and had stopped carrying information: `file`/`file[]` wore red alongside `error`, so a failed run and a PDF read the same on the canvas; `video` and `messages` sat in the same family; `trigger` was purple, shared with `boolean`, and matched neither its own wire nor the colour the server sent. `tool` needed no move — it was already amber, and is now reserved there. The re-cut: **`file`/`file[]` red → teal**, **`video` teal → fuchsia**, **`messages` fuchsia → orange**, **`array` amber → violet**, **`trigger` purple → ink**. **This is a visible change on every canvas** — handles, chips and shape glyphs on those lanes are a different colour — and it is a change to `DEFAULT_PORT_CONFIG` only, so an app serving its own port config is untouched.
  - **`--fd-node-red` is reserved for `error` and `--fd-node-amber` for `tool`.** Point a data lane at either and you undo the one distinction the palette exists to carry. `amber` and the new `ink` must also track their wires — `--fd-edge-tool` and `--fd-edge-trigger` — or an edge changes colour halfway along its length.
  - The rule behind the rest: **a complex lane wears the hue of the shape it is made of.** `messages` joins `json`/`json[]` on orange because a message list is an array of objects; a _typed_ array inherits its element's hue (`string[]` emerald, `file[]` teal), which is why only the untyped `array` needs a token of its own; and an unclear shape falls back to the sink's slate. `docs/theming.md` now lists which lanes wear which token and states all of this, instead of printing a bare hex table.
  - Two new tokens, both `@public`: **`--fd-node-violet`** (`#7c3aed` light, `#a78bfa` dark) for the untyped `array`, and **`--fd-node-ink`** for `trigger` — deliberately not a hue, resolving to `--_gray-9` / `--_gray-3` exactly as `--fd-edge-trigger` does. A fixed `#18181c` here disappears against the dark canvas.
  - `flowdrop` (the Drupal module) moves its served payload identically, so an editor running against library defaults and one running against that payload agree on **all 24 lanes** — verified pairwise.
  - Also documented in `docs/theming.md`, because it is the trap under all of this: if you redeclare `--fd-node-*` in a stylesheet that loads **after** this library's, redeclare the dark block too. A bare `:root` override loading later wins in both themes at equal specificity and silently flattens dark mode to the light values.

- **`WorkflowInterfaceEntry.schema` is a property fragment, not an object schema.** It was typed `InputSchema | OutputSchema` — a whole `{properties: {…}}` object — while nothing in the library populated it, which would have been wrong the moment something did. It is now `WorkflowInterfaceSchema` (`Partial<InputProperty>`): one port's JSON Schema fragment, every key optional, derived from the existing property type rather than restated. No runtime behaviour changes; nothing read or wrote this key.

- **The server's `dataType` on an interface entry is now the port's lane.** This library has always typed `WorkflowInterfaceEntry.dataType` as `NodeDataType` and rendered it through the lane-vocabulary picker, but fddo filled it with the fragment's JSON Schema `type` — so an `error` port arrived as `object` and a `messages` port as `array`, and the panel's lane chip contradicted the port the entry was bound to. fddo now sends the lane there and the JSON Schema fragment in `schema`. Nothing changes on this side of the wire; the values simply stop lying. **Needs a backend that serves it** — an older fddo still sends the JSON Schema word.
  - Unchanged, and worth knowing: the server derives both keys from the bound inner port and **ignores them on write**. An author picking a lane in the interface panel is choosing a value the next read replaces. Persisting an author-chosen lane needs a server column that does not exist yet.

## [2.4.0] - 2026-08-23

### Added

- **A port's shape now comes from the server when the server declares one.** fddo 2.x serves a JSON Schema per lane (`PortDataTypeConfig.schema`, from its port-shape registry), and `portShape()` reads that schema's `type` ahead of the client's static lane table. The table stays as the fallback — it is what answers on an older fddo, on a third-party server implementing only the port-config endpoint, and on the library's offline defaults, which carry no schemas on purpose. A site's own shape now shapes its own lane: declare `Order` as `type: object` and its ports draw `{}` without this library having heard of it.

- **Template variables drill into the fields a port's lane declares.** A template author could reach an `error` port and nothing inside it. A port with no schema of its own now resolves one from its lane, so the four fields of an error payload are offered as `error.message`, `error.code`, `error.node_id` and `error.retryable` — declared once on the lane, restated nowhere. `NodePort.schema` stays empty and stays the per-port refinement slot: what wants it is the narrower schema a run observed for this port on this node, which is per-instance information and could never travel on a payload cached per node type.
  - **This needs a backend that serves it.** fddo serves lane schemas on `2.x`; anything older serves none, and autocomplete then stops at the port exactly as it did before. One caveat worth knowing: a site with a stored `port_config` entry for a lane replaces the composed entry outright, `schema` included — so a site that once customised the `error` lane sees no field list until it re-adds one. That is the port-config overlay's existing whole-entry merge semantics, not a new rule.

### Changed

- **`getVariableSchema()`'s trailing arguments became one context object.** It had grown to eight positionals, the last three optional and one of them a service, so a call site read `..., workflowId, authProvider, fd.portCompatibility)` and could not be read without counting commas. It is now `(endpointConfig, node, nodes, edges, config, {workflowId, authProvider, portCompatibility})`. **Not a public break** — `variableService` is not exported from any package entry point; the change is listed because its docblock's examples were wrong in the released source (they omitted the first argument entirely) and are now correct.

### Deprecated

- **`portGlyph()`** — use `SHAPE_GLYPH[portShape(checker, port)]`, which is what it does. Both it and the map shipped in 2.3.0's public surface and only one of them needed to. It keeps working until 3.0.0.

### Fixed

- **The reserved `error` port drew `?` on every node.** fddo declares the `error` lane as `type: object` and has since its shape registry shipped; the client's lane table has no `error` entry, so the shape fell through to `unknown` while the lane chip beside it was correctly coloured red and — after the change above — while autocomplete was offering the payload's four fields. It draws `{}` now. Same class of disagreement for any served lane the table does not name.

- **Six responsive utility classes had never matched anything.** `.flowdrop-sm\:flex`, `.flowdrop-md\:hidden` and their siblings escaped the colon twice, so the selectors were never valid; nothing in the library or the demo apps used them, and this repo lints no CSS, so nothing was ever going to say so. Removed rather than repaired — two display utilities across three breakpoints is not a responsive system, and a consumer needing one can write it against their own breakpoints.

## [2.3.0] - 2026-08-22

### Added

- **A port says what SHAPE it carries, separately from which LANE it belongs to** — every port row on the canvas and in the inspector now draws a small coloured glyph for its JSON-Schema shape (`S` text, `#` number, `B` true/false, `[]` list, `{}` object, `?` unknown, `T` trigger, `()` callable) beside a quiet outlined chip holding the lane's name. Colour used to carry both facts at once and so carried neither well: `messages` and `json` are different lanes with different colours, but nothing on screen said one was a list and the other an object. Now the glyph says the shape, the colour still says the lane, and the whole treatment survives with colour stripped.
  - **This is a visual change on every node.** The lane chip is outlined rather than filled, and it now reads the lane's served display name (`String Array`) where it used to print the raw id (`string[]`). The id moves into the chip's tooltip, which previously just repeated the text. Badging the id is why authors read `datetime` and `messages` on a canvas, and why naming pressure landed on lane ids that other repos pin — with the name in the chip, ids go back to being machine keys and a site can ship a lane called "Customer Order" whose id is `order`.
  - **The row is laid out as two columns.** The shape glyph sits against the node's outer edge beside its handle and the lane chip against the node's inside, with the port name filling the space between and ellipsizing when it runs out. Both columns hold their x-position down the whole node, so shape is scannable vertically — which is what earns it the row's one saturated mark. The cost is that the chip now sits further from the name it describes.
  - **Where the shape comes from.** The server's `NodePort` carries no JSON Schema type — `schema?` has been declared "for template autocomplete" since 2.0 and no producer has ever populated it — so the shape is derived from the lane by a static table. That ships against every backend, including older fddo and third-party servers implementing only the port-config endpoint. It cannot tell `integer` from `number` (the server already collapses both onto lane `number`, so nothing is lost) and it answers `?` for a site-defined lane, which is honest rather than wrong.
  - **The media lanes `file`, `image`, `audio`, and `video` draw `?`.** Asked directly, the reference backend has no answer: they are served vocabulary with no declaring port, and its schema-type→lane resolver cannot emit them. "A URI string" was a plausible guess with nothing behind it.
  - **A gateway's branch rows get the same treatment, in the same order** — a branch reads `(Trigger) Name [T]` against the node's right edge like every other output row, so the shape glyphs line up as one column beside their handles. The gateway draws its rows through `PortTypeBadge` instead of composing them itself, which is the only reason the order can no longer disagree between the two; the badge grew a `label`, an `active` flag and a leading slot for it, because a branch is an authored control-flow path with no port id and no port name. `active` is a flag rather than a class name on purpose: Svelte's scoped CSS does not reach into a child component, so a caller passing its own class would hand over one that never applies.
  - **The lane id is now mouse-only.** It lives in the chip's `title`, which is not reachable by keyboard or screen reader; the served name in the chip text is. The glyph itself is `aria-hidden`: it restates the lane beside it, so announcing it would add an utterance per port and no information.
  - New exports from `@flowdrop/flowdrop/editor`: `portShape`, `portGlyph`, `SHAPE_GLYPH`, the `PortShape` type, and the `PortTypeBadge` component. New public CSS classes `.flowdrop-port-symbol`, `.flowdrop-badge--outline`, and `.flowdrop-badge--sm`. The symbol chip takes only its colour inline, as `--fd-port-symbol-color`; everything else about it — including the tint ratios and the `--fd-port-skin-color` override — is in the stylesheet, so a consumer can restyle it without `!important`.
  - `portShape(checker, port)` is the seam for improving the source: a release where the server declares a shape per lane, or populates `NodePort.schema`, changes that one function and no call site. It takes the port-compatibility checker — the same source colour reads — so a lane resolves to a shape exactly as it resolves to a colour: aliases followed, casing ignored, served vocabulary first. A lane with a colour and no shape would draw a coloured `?`; the two tables are now asserted total over each other.

- **`pipelineSignalService` has tests** — it had none. Every refusal it returns drives a different user-visible explanation, and the mapping was entirely unasserted. Both classification paths are now pinned, along with accepted-is-not-applied, the unsupported-backend case, and the synthesized-message fallback.

### Fixed

- **On library defaults, no port could connect to anything** — `createDefaultConfig()` shipped `ports` as `{dataTypes: [], compatibilityRules: [], defaultDataType: 'mixed'}`. That reads as a permissive default and is the exact opposite of one: `buildCompatibilityMap()` seeds itself from `dataTypes`, so an empty list means every port refuses every edge, and the `mixed` default named a lane the list never declared. It points at `DEFAULT_PORT_CONFIG` now — the shipped defaults are the default.

- **`DEFAULT_PORT_CONFIG` was missing three lanes** — `any`, `mixed` and `messages`. Absent is not "unstyled": a lane the list never declares is compatible with nothing, not even another port of its own lane, so a `messages` port on library defaults would not wire up at all. `mixed` is now the sink and carries rules in both directions — it is worn by outputs as much as inputs, so letting things in is only half the job, and an alias of `trigger` would not have covered the other half because aliases copy the outgoing set only. `defaultDataType` becomes `mixed`: a port with no declared lane constrains nothing. The ids now match the backend's `PortDataType` enum exactly, and nothing enforces that they keep matching — until the port config is generated, a lane added server-side has to be added here in the same change.

- **The `messages` lane had no colour at all** — its config named `var(--fd-node-fuchsia)`, a token referenced in exactly one place in the library and defined in none. Every use resolved to nothing: the chip tint, the shape symbol and the port handle all fell out as invalid at computed-value time, and the `--fd-node-slate` fallback could not catch it (the property _was_ set — to a string naming an undefined property). The token is now defined in both themes, `#d946ef` light and `#e879f9` dark, following the ramp's own construction. It also stopped being survivable: deriving the fallback colour map from the shipped config (below) copies the broken value into the pre-load path, where `messages` previously fell through to a valid slate.

### Changed

- **The sink `mixed` is slate, not teal** — a port that constrains nothing has nothing to claim, and slate is already the colour an unrecognised lane falls back to. On teal it sat in the media family beside `video`, sharing a hue with the one thing it is definitionally not. Its glyph was already `?`; now the colour agrees. **The served port config decides this at runtime** — a backend still serving teal for `mixed` still renders teal, so fddo moves with it.

- **The fallback data-type colour map is derived from the shipped port config, not hand-maintained** — `DEFAULT_DATA_TYPE_COLORS` was a third, independent colour list, and it had drifted from `DEFAULT_PORT_CONFIG`: `mixed` was orange against the config's teal, and the typed-array lanes (`string[]`, `json[]`, …) and `messages` had no entry at all, so they painted slate. It only applies before the backend's port config loads — which is exactly when the first render happens, so it was seen. The legacy spellings that were never lane ids (`text`, `list`, `integer`, `float`, `object`, `document`, `picture`, `sound`, `movie`, `branch`) survive as an explicit alias layer.

- **Pipeline signal refusals are classified by the backend's `error_code`, not by its prose**
  - All three of the reference backend's signal refusals answer `409`, so `classifyRefusal()` told them apart by matching substrings of the human `error` string — `terminal`, `already pending`, `no active pause`. That made the server's wording load-bearing across a repository boundary: a reword that dropped a substring silently reclassified the refusal, the operator was shown the wrong explanation, and nothing errored on either side. The backend now publishes a stable `error_code` beside `error` (`PIPELINE_TERMINAL`, `INWARD_SIGNAL_ALREADY_PENDING`, `NO_ACTIVE_PAUSE`), and it is preferred whenever present.
  - **The substring path stays as the fallback**, because this client talks to backends it does not ship with and one predating the codes still answers a 409 with nothing but prose. It is removed when the oldest supported backend emits codes, not when the newest does.
  - An `error_code` this client does not recognise now yields `rejected` rather than falling through to the substring guess: an unmapped code still proves the backend classified the refusal deliberately, so guessing from its wording would override a considered answer.

## [2.2.2] - 2026-08-18

### Fixed

- **The interface's last entry could not be removed.** Removing the only remaining entry did nothing — the row stayed on screen. It surfaced most often as "I cannot delete the output entry", since that is usually the last one standing. An emptied interface was reported as `undefined`, which is indistinguishable from "no interface supplied, leave it alone", so the removal was dropped before it reached the store — and, because the save omitted the key for the same reason, a cleared interface came back on reload even once the row had gone.

## [2.2.1] - 2026-08-18

### Fixed

- **Authoring examples on a workflow interface input was impossible.** The entry card rendered its "More options" disclosure as a reactive attribute, so every edit inside the card — adding an example, committing one — re-ran it and forced the disclosure shut. Because the examples list lives inside that disclosure, the fields collapsed out from under the author mid-edit: focus fell to `<body>` and every keystroke after it was silently dropped. The disclosure is now state, seeded once from whether the entry needs attention and owned by the author from then on.
- **A card's open fields stayed behind when entries were reordered.** Interface entries had no identity to key on, so the entry list was keyed by position and per-row state belonged to the slot rather than to the entry. Reordering two entries left the open card behind, and removing an entry handed its open state to a neighbour. Rows now carry a client-side identity, kept out of the wire format, that moves with the entry.

## [2.2.0] - 2026-08-18

### Added

- **`workflowFormats` mount option.** Pass the format ids a host actually supports (e.g. `['flowdrop']`) to scope the "Workflow Format" select in Workflow Settings to that set. With one or zero options remaining the field is hidden entirely rather than rendered as a single-choice select, and an unknown id filters to nothing instead of erroring. Omit the option to keep offering every registered format.

### Fixed

- **Applying workflow settings could rewrite a non-default format.** When the format field is absent from the settings form the applied config carries no `format` key, and the handler fell back to `DEFAULT_WORKFLOW_FORMAT` — silently rewriting a workflow's stored format on an unrelated name or description edit. It now falls back to the workflow's current format.

## [2.1.1] - 2026-08-18

### Fixed

- **Interface bindings resolved against the wrong side of a node.** A `PortBinding` carries no direction, and resolution re-derived one by searching a node's inputs first. Because a `portId` is only unique within one side of a node, any node declaring an input and an output under the same id resolved to the wrong port — `chat_output` ships exactly that shape (input `message`, output `message`), so every output entry bound to it reported a spurious direction mismatch against a port the binding picker never offered. Resolution now prefers the owning entry's own direction and falls back to the other side, so a genuinely misdirected binding is still reported. This also corrects the `hidden` exposure check, the `type-mismatch` check, and the bound-port ring, all of which were reading the opposite port for such nodes.
- **Saving or exporting a workflow stripped its declared interface.** `globalSaveWorkflow` and `globalExportWorkflow` rebuild the workflow from an explicit key list and neither named `interface`; since an absent `interface` means "declares no contract," a save dropped the contract and an export/re-import round trip lost it.

## [2.1.0] - 2026-08-18

**The workflow interface release.** A workflow can now declare its public call signature — named inputs and outputs bound to internal node ports — and author it in a dedicated settings panel. Entirely additive: workflows without an `interface` behave exactly as before.

### Added

- **`Workflow.interface`** — the workflow's public contract. New `/core` types `WorkflowInterface`, `WorkflowInterfaceEntry`, and `PortBinding`: each entry maps a stable public `id` (plus optional `name`, `description`, `dataType`, `required`, `defaultValue`, `examples`, `schema`, and server-owned `meta`) to exactly one internal port binding. Control-flow ports (`trigger`/`tool` data types and the loop-back port) are not bindable — they are orchestration, not call signature.
- **Interface panel in workflow settings.** The workflow settings dialog gains an Interface tab powered by the new `WorkflowInterfaceEditor`: per-entry status dot (ok, unbound, dangling, hidden, over-bound, type mismatch) with plain-language explanations, a binding picker limited to exposed ports, and an inline "already receives a value from …" conflict message when a bound input port also has an incoming edge.
- **Progressive disclosure + "Pull from port".** An entry's resting state is just its public id and binding; name, data type (with a one-click "Use port type" mismatch fix), required, description, default value, and examples sit behind a "More options" disclosure that auto-opens on a type mismatch. A "Pull from port" button copies the bound port's declared fields into the entry — it never derives the public `id` from the internal port name.
- **Example values for callers.** `WorkflowInterfaceEntry.examples` (inputs only, never validated against `schema`) with add/remove editing in the panel.
- **Launch preflight.** `workflowLaunchService` accepts the `workflow` in its launch options and validates the provided inputs against the declared interface before any network call — unknown input keys and missing required inputs (honoring `defaultValue`) return an `invalid-input` result locally.
- **Canvas marker for bound ports.** Port handles referenced by an interface binding render a ring (themeable via `--fd-ring`), so the workflow's public surface is visible on the canvas itself.
- **Data types from the instance vocabulary.** The panel's data-type select is sourced from the instance's port configuration (`fd.portCompatibility.getEnabledDataTypes()`); a stored value outside the vocabulary is kept as an extra option instead of being silently dropped.
- **API surface.** `interface` schemas in the OpenAPI spec and the generated workflow JSON schema; the `demo_tool_workflow` mock fixture exercises the full contract. New `workflowInterface` message-catalog domain for every string in the panel.

### Changed

- **Node swap preserves the interface.** Swapping a node rewrites interface bindings to the replacement node's mapped ports in the same history entry, so undo restores both the graph and the contract together.

## [2.0.1] - 2026-08-14

### Fixed

- `dynamicPortToNodePort()` rendered a blank port label when a dynamic port was supplied without a `label`; it now falls back to the port's `name`. `DynamicPort.label` is accordingly now optional in the type definition.

## [2.0.0] - 2026-08-04

**FlowDrop 2.0 GA.** The `latest` dist-tag moves from 1.15.0 to 2.0.0; `npm install @flowdrop/flowdrop` now installs 2.x. Upgrading from 1.x is a breaking change — read [MIGRATION-2.0.md](./MIGRATION-2.0.md) first.

Code-identical to `2.0.0-beta.11` apart from a lint-hygiene fix (two `svelte-ignore` comments that no longer suppressed anything). The eleven betas published between 2026-06-07 and 2026-07-31 are the release notes for this version — each is kept below, and the full breaking-change list with per-item migration steps is in [2.0.0-beta.1](#200-beta1---2026-06-07).

### What 2.0 is

- **The explicit-instance era.** Every mount creates an isolated `FlowDropInstance` — workflow, history, playground, interrupts, categories, API config, registries, port compatibility. Multiple editors coexist on one page without clobbering each other, and SSR no longer leaks state across requests. The ~95 module-level delegates that made a page-default singleton the de-facto API are gone; state comes from `mountFlowDropApp(...).instance` or `getInstance()`.
- **An API surface that tells the truth.** Props the components never read are deleted rather than silently ignored, documented options that did nothing (`height`/`width`, `workflow` on `mountWorkflowEditor`, `spellChecker`, `required`, `placeholder`) now work, the main entry is a minimal front door instead of an `export *`, and each name has exactly one home.
- **A playground you can operate.** Slash commands, pipeline signals (`pause`/`resume`/`cancel`), message-free run launches, session reset, µs-precision job durations, and full job-detail expansion — added across the beta line.
- **Authentication through providers.** `EndpointConfig.auth` is replaced by an `AuthProvider` (`StaticAuthProvider`, `CallbackAuthProvider`, `NoAuthProvider`), and draft storage is configurable (`draftStorage`) with an end-user opt-out.

### Breaking Changes since 1.15.0

Summarized here; each item is documented in full under [2.0.0-beta.1](#200-beta1---2026-06-07) with its migration path.

- Module-level store APIs removed — instances are the API.
- API access, registries, and port compatibility are instance-scoped (`fd.api`, `fd.nodes`/`fd.fields`/`fd.formats`, `fd.portCompatibility`).
- `EndpointConfig.auth` removed — use an `AuthProvider`.
- The main entry exports only the bootstrap surface; barrels no longer re-export each other's names.
- `mode` prop replaces `readOnly` + `lockWorkflow`; `<App>` event handlers are flat `on*` props.
- v1.8-deprecated message props and the `ChatPanel` `showChatInput`/`showRunButton`/`showLogs` flags are removed.
- Workflow `metadata` is required and `metadata.version` is now `metadata.schemaVersion` (1.x JSON heals on load).
- localStorage keys are instance-scoped (existing drafts migrate on first read).
- `mountWorkflowEditor` drops `nodes`; `WorkflowEditor` drops six never-read props.

### Fixed

- Two `svelte-ignore a11y_click_events_have_key_events` comments in `ConfigPanel` and `SurfaceOverlay` suppressed a warning that no longer fires (both backdrops handle `onkeydown`), tripping `svelte/no-unused-svelte-ignore`. Removed; no runtime change.

## [2.0.0-beta.11] - 2026-07-31

Eleventh 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release gives the playground an **operator control lane**: slash commands typed in the composer act on a session or on a running pipeline without entering the conversation as chat turns, and a run can now be started without fabricating a user message. It also stops the AI assistant re-arranging hand-made layouts unasked, tells it what actually happened to the commands it emitted, and fixes an empty config panel for node types that contribute no schema.

### Added

- **Slash commands in the playground composer.** A leading `/` routes input to the control plane instead of the pipeline, so composer input stops meaning exactly one thing ("launch a run with this as input"). Ships `/help`, `/run`, `/new`, `/stop`, `/reset`, `/delete`, `/pause`, `/resume` and `/cancel`. Commands never become session messages — control traffic that entered the conversation would be replayed as chat input on the following turn — and their results render as transient composer feedback instead. Opt-in per surface via `enableCommands` (default `false`), because the lane is only safe where the send handler actually dispatches commands: a surface that forwards input straight to a backend would post `/stop` as literal text. `//` escapes a literal leading slash, consuming exactly one so the rule composes, and an unrecognised command reports itself as unknown with distance-1 suggestions rather than being forwarded as a message — a typo must not launch a run with `/stpo` as its input.
- **Pipeline signals — `pause`, `resume`, `cancel`.** Signals travel _into_ a running pipeline, the opposite direction from interrupts, which a node raises and awaits. Acceptance is not application: backends observe signals cooperatively between steps, so the in-flight step always finishes first and the new `PipelineSignalService` reports `accepted` rather than claiming the run is paused, leaving the status poll to report what actually happened. Refusals ("the run already finished", "not paused", "already pending") come back as typed results rather than thrown errors, since they are outcomes to render. New `signals` endpoint block, with its own group-level `baseUrl`.
- **Starting a run without posting a message.** New `WorkflowLaunchService` and a `workflows.run` endpoint. Sending a message to start a run fabricates a user turn that is indistinguishable downstream from something the user actually typed; hosts that wire `onRunWorkflow` get a RUN button and a `/run` command that launch instead. `/run --key=value` passes named inputs. A rejected launch distinguishes bad inputs (the caller's to fix) from an invalid workflow (an authoring problem), surfacing the backend's own per-field locators.
- **Command autocomplete palette.** Typing `/` offers the commands available against the current configuration, reusing the editor console's listbox so both surfaces look and behave alike. Completes command _names_ only — argument values would mean guessing a workflow's declared launch inputs, which live server-side, and offering inputs the backend then rejects.
- **Optional session reset endpoint.** `playground.resetSession` plus `PlaygroundService.resetSession()`, for returning a stuck session to idle.
- **`behavior.chatAllowLayoutChanges` (default `true`).** When off, `AIChatPanel` skips layout commands rather than executing them. See the layout fix below; the default preserves existing behaviour.
- **`hideLabel` on `FormToggle`.** Keeps the state text as the switch's accessible name without rendering it. Defaults to `false`, so every other toggle is unchanged.

Commands are available **only where their endpoint is configured** — a host pointed at a backend without session reset gets no `/reset`, rather than a command that 404s. Commands bind to endpoint _keys_, never to paths or to any one backend's vocabulary, so this works against any API implementing the shape.

### Fixed

- **The assistant re-arranged hand-made layouts unasked (#36).** Auto-beautify re-positions every node, so an unrequested `layout auto` / `layout beautify` destroyed a hand-crafted layout. The root cause was the prompt rather than the executor: the DSL prompt docs told the assistant to auto-arrange after building and to always end with `canvas fitview`. Both mandates are gone, layout commands are marked user-requested-only and must be emitted alone so they can be undone independently. Since the library cannot control how a remote backend renders those prompts, `chatAllowLayoutChanges` adds a local enforcement point.
- **Triple-quoted blocks swallowed every later command (#35).** The response _extractor_ only closed a `"""` block when a line was exactly `"""`; an assistant that put the closer at the end of a content line left the buffer open, collapsing 7 commands to 2 and consuming the closing fence and trailing prose. Both the extractor and the parser now track delimiter _parity_ (escaped `\"""` excluded), so a closer is valid inline or on its own line.
- **The assistant was never told what happened to its commands (#35).** `getHistory()` sent only the explanation, and approve/dismiss outcomes lived purely in UI state — which is what drove the duplicate-node loop on "try again". History now carries the raw response plus a per-command outcome report (APPLIED / FAILED / SKIPPED / DISMISSED / NOT APPLIED YET), read at send time so it is always current.
- **Node-level settings vanished for node types with no config schema (#34).** `ConfigForm` rendered its whole form inside one `{:else if configSchema}` branch, so a node whose type contributes no schema fell through to "No configuration options available" — taking the node-level settings the editor owns (port order and exposure) down with it. A reserved `ports` field is now composed into the node's effective schema, so a schema-less node with ports simply has a schema. No-op when a backend already serves a `ports` property, when there is no node, or when the node has no ports to configure. Nothing is persisted on panel open.
- **Port drags started a text selection in Safari (#37).** Dragging from a port handle text-selected content outside the canvas. xyflow sets `user-select: none`, but WebKit still _begins_ a selection drag from a mousedown on unselectable content, anchoring at the nearest selectable text; node and pane drags call `preventDefault()`, xyflow's `Handle` does not. A capture-phase `mousedown` on the canvas wrapper now suppresses the gesture for primary-button presses inside `.svelte-flow__handle` and re-applies the focus the default action would have moved.

### Changed

- **`CommandExecutionStatus` gains `'skipped'`.** A widened union: consumers switching exhaustively on it will need to handle the new member. A skip is a non-failure, so the rest of a batch still applies and no retry feedback is generated.
- **Port rows in the ports widget are more compact.** The written "Exposed"/"Hidden" label next to each switch reserved a label column and let long port names widen the row. The switch alone now carries the state; a hidden row's name and type badge are dimmed to stay legible, and both ellipsize with `title` attributes preserving the full text.
- **`buildEndpointUrl` accepts a base-URL override**, so a group of endpoints can sit under a different prefix from the rest of the config. Additive — existing three-argument calls are unchanged.

### Internal

- The range field's one-time step inference reads its initial value inside `untrack()`, making the read-once intent explicit and clearing a `state_referenced_locally` warning. No behaviour change.
- Restored the missing `## [2.0.0-beta.9]` heading below: that release's summary and its "Fixed" section had been absorbed into beta.10's section since the beta.10 release commit.

## [2.0.0-beta.10] - 2026-07-22

Tenth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release reworks how node-config edits are committed and how the undo stack records state, fixing two editor bugs (a Safari save failure and a multi-step undo that reverted more than one edit) and the freeze that the prior on-blur commit was working around. It also re-establishes the editor font on the standalone `ConfigModal` export.

### Fixed

- **Safari dropped config edits toggled with a checkbox or select (#38).** Node config committed only on the config form's `focusout`, but WebKit doesn't focus checkboxes/selects on click — so toggling one and clicking Save never fired `focusout` and the edit was lost. Node config now commits **live** per change (no focus dependency), making the bug structurally impossible. Workflow settings keep the blur-commit path but retain an immediate commit for discrete controls, so they stay correct on Safari too.
- **A single undo reverted more than one edit (#39).** The undo stack stored the _pre-change_ state of each mutation, so after two or more sequential edits a single undo skipped a step (reverting two edits at once) and redo could not reconstruct the intermediate state. The stack now stores **post-change** snapshots — the stack top is the current committed state — so one undo == one edit. `WorkflowStore` mutations (`addNode`/`removeNode`/`addEdge`/`removeEdge`/`updateNode`/`batchUpdate`/`swapNode`) push after mutating, and config-edit transactions commit their final state.
- **The editor no longer freezes while typing in a config field.** The old on-blur commit was itself a workaround for committing on every change deep-cloning the whole workflow onto the undo stack, pushing a per-keystroke undo entry, firing `onWorkflowChange`, and recomputing edge geometry — all per keystroke. A field-editing session now applies each change cheaply inside a lazily-opened history transaction and coalesces into a single undo step; the workflow event fires and edges refresh once per session, on finalize.
- **Standalone `ConfigModal` inherited the host page's font.** `ConfigModal` (exported via `@flowdrop/flowdrop/editor`) is mounted standalone by embedders on bare host pages, so its `font-family: inherit` text fell back to the host theme font (e.g. serif on Drupal) instead of the FlowDrop sans. It now declares its own `font-family` on the modal root, mirroring the `SurfaceOverlay` / `ConfigPanel` fix from beta.9.

### Changed

- **History commits now require the final state, and undo/redo finalize any open edit first.** Hardening follow-up to the #39 fix: `commitTransaction(finalWorkflow)` is now required (the pre-change `?? transactionSnapshot` fallback that could silently reintroduce the off-by-one is gone). The service no longer guesses at the live state to auto-commit a dangling transaction inside `undo()`/`redo()`; instead the state owners finalize first (a `HistoryStore` before-navigate hook wired to `finalizeNodeConfig()`, and command-dispatch undo/redo), and if the service still finds an open transaction it abandons it with a warning rather than committing wrong state. New shared `clearTransaction()` internally.

## [2.0.0-beta.9] - 2026-07-12

Ninth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. A follow-up fix to the relocatable surfaces shipped in beta.8: config surfaces hosted in the modal placement (and the config panel's pop-out) now keep the editor's font instead of falling back to the host page's default.

### Fixed

- **Modal config surfaces no longer inherit the host page's font.** The `SurfaceOverlay` (modal placement) and the `ConfigPanel` pop-out both portal to `document.body` so their fixed backdrop escapes any ancestor that establishes a containing block. That also moved them out of the mount container that carries the app font, so — since the library sets no base font of its own and relies on inheriting the host's — the modal fell back to the page default (rendering as serif on a bare Drupal editor page, whose `<body>` resolves to `Times`) while the rest of the editor stayed sans-serif. Each portalled backdrop now re-declares `font-family: var(--fd-font-family, system-ui, -apple-system, sans-serif)`, mirroring the mount container's own declaration, so a portalled surface matches the editor and still honours a consumer's `--fd-font-family` override.

## [2.0.0-beta.8] - 2026-07-11

Eighth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release makes auxiliary surfaces relocatable: the config panel and the console/AI Assistant group are no longer pinned to fixed spots — each can be hosted in the **right sidebar**, a **centered modal overlay**, or the **bottom panel**, chosen independently per surface. Surfaces routed to the same host coexist as tabs. Defaults are unchanged (config in the sidebar, console/chat in the bottom panel), so existing embeds look and behave exactly as before.

### Added

- **Configurable surface placement.** A new `SurfacePlacement` enum (`'sidebar' | 'modal' | 'below'`) with two UI settings — `configPlacement` (default `sidebar`) and `consolePlacement` (default `below`) — controls where the config panel and the console/AI Assistant group are hosted. Both are exposed in the Settings panel and as `configPlacement` / `consolePlacement` mount options; the mount options **seed** the setting on first load without overriding a returning user's persisted choice (library default < host default < user snapshot), via the new `seedUiDefaults` store helper. Modelled as one enum per surface so invalid combinations (two hosts at once, or none) are unrepresentable.
- **`TabbedSurface` component.** A reusable tabbed container that hosts one or more surfaces in the sidebar, bottom panel, or modal. All tab bodies stay mounted (toggled via `display`) so surface state — console scrollback, chat history, in-progress form edits — survives tab switches, and the tab bar hides itself when only a single surface is present so a lone surface reads as a plain panel.
- **`SurfaceOverlay` component + `portal` action.** A modal shell that hosts a surface (or a `TabbedSurface` of several) in the `modal` placement, closable via Esc, backdrop click, or the close button. It portals to `document.body` through a new `portal` Svelte action so its fixed backdrop escapes any ancestor that establishes a containing block (`transform`, `filter`, `backdrop-filter`, …); the action is a no-op during SSR.

## [2.0.0-beta.7] - 2026-07-09

Seventh 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. Dynamic config schemas become composable and self-refreshing. A dynamic-schema endpoint can now **layer onto** a node's static schema instead of replacing the whole form — merging in the fields it owns, or targeting a single region — so an endpoint only returns what it actually drives and the rest of the form stays exactly as authored. The fetched form also **refetches on its own** when a config value its URL depends on changes (e.g. picking a different trigger `event_type`), rather than loading only once on mount. All additive: the historical whole-form `replace` behaviour is still the default, so existing dynamic-schema configs are unchanged.

### Added

- **Dynamic config schema can layer onto the static schema (`mergeStrategy` + `target`).** `DynamicSchemaEndpoint` gains two optional fields. `mergeStrategy: 'replace' | 'merge'` — `merge` combines the fetched schema with the node's static schema (`schema` prop / `metadata.configSchema`): properties are merged (fetched wins per key), `required` is unioned, so an endpoint only has to return the fields it drives. `target` — a dot-path of property keys (e.g. `"advanced"` or `"advanced.retry"`) that restricts the fetch to one region of the form, splicing the fetched schema in at that location and leaving every other field static; `mergeStrategy` then decides replace-vs-merge at that node. Both default to whole-form `replace`, matching prior behaviour. When `merge`/`target` is configured, the schema is now fetched even if a static schema is present (previously a static schema suppressed the fetch). New `applyFetchedSchema` util backs the combination.
- **Dynamic schema auto-refetches when its inputs change.** `ConfigForm` now watches the resolved endpoint URL — template variables substituted from the node context — as a reactive key and refetches whenever it changes, so choosing a different value that the endpoint depends on (e.g. a trigger's `event_type`) reloads the matching schema instead of showing the schema captured at mount. A fetch already in flight is left to settle before the next one runs, and the key only reflects what the URL actually references, so static endpoints never spuriously refetch. New `resolveDynamicSchemaKey` export.
- **Dynamic schema endpoints can return a companion `uiSchema`.** When the endpoint response includes a `uiSchema` (read from `uiSchema`, `data.uiSchema`, or `schema.uiSchema`), `ConfigForm` uses it to lay out the fetched schema and caches it alongside the schema. It takes precedence over the node's static-metadata `uiSchema` — which can only reference the static schema's fields and would mislay a server-hydrated form — while a directly-passed `uiSchema` prop still wins. `DynamicSchemaResult` and the cache entry gain an optional `uiSchema`.

### Fixed

- **Config values are no longer silently dropped on save.** `ConfigForm` rebuilt the saved config solely from the active schema's properties, so any stored config key the schema didn't render — for example after a dynamic schema returned a narrower field set — was lost on the next blur/save. The commit paths (`onChange` on blur, and explicit save) now preserve config keys the active schema doesn't own, with the rendered fields still taking precedence.
- **`invalidateSchemaCache` now matches the fetch cache key.** It built the node context without the `workflowId`, so for endpoints whose URL references `{workflowId}` it resolved a different cache key than `fetchDynamicSchema` and failed to evict the entry — a manual schema refresh then re-served the stale cached schema. It now accepts `workflowId` (matching the fetch context); the context-building for schema-URL, external-edit-URL, and cache-key resolution was consolidated so they can no longer drift apart.

## [2.0.0-beta.6] - 2026-06-22

Sixth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release unifies port **order** and **exposure** into a single per-instance `data.config.ports` value and makes exposure semantic — "what you see is what runs": a not-exposed port is hidden on the canvas, not wireable, and not runtime-overridable. The two older, separate mechanisms (`extensions.ui.portOrder` for order and `hideUnconnectedHandles` for visibility) are removed. A single combined "Ports" widget in the config panel now handles both reorder and expose/hide per port, and reserved ports (the `error` output and `trigger`/`tool` control ports) sort to the bottom automatically.

### Breaking Changes

- **Port order + exposure unified into `data.config.ports`.** Order and exposure are now one per-direction ordered list of `{ id, exposed? }` entries (`PortsConfig`): array position encodes display order, and the optional `exposed` flag overrides the port's metadata `exposedByDefault` — stored only when it diverges. An untouched node persists no `ports` key. This replaces `extensions.ui.portOrder` (removed) and the interim `exposedPorts` map. Consumers that read or write either must migrate to `config.ports`; the OpenAPI/JSON schema (`PortsConfig`, `PortConfigEntry`, `NodePort.displayOrder`) was updated to match.
- **`hideUnconnectedHandles` removed end-to-end.** Visibility is no longer derived from connection state. A port renders iff it is exposed (`config.ports` override, else metadata `exposedByDefault`, which defaults to exposed). Dropped from `NodeUIExtensions`, every node renderer, the config form, fixtures, and the schema; `hiddenPorts` retired with it.

### Added

- **Combined `FormPorts` widget.** A single "Ports" group in the config panel renders one row per port with reorder (up/down) and an expose/hide toggle, replacing the separate Port Order panel and the interim exposed-ports widget. Edits write the minimal `config.ports` value and collapse back to `undefined` on the default order with no exposure override.
- **`NodePort.displayOrder` + automatic reserved-port ordering.** A cosmetic default sort weight (ascending; ties on declaration order). Reserved ports — the `error` output and `trigger`/`tool` control ports — sink to the bottom of their direction automatically via `RESERVED_PORT_DISPLAY_ORDER`, with no value required from authors; an explicit `displayOrder` overrides. New `byDefaultOrder`, `orderPortsFor`, `isPortExposed`, and `isReservedPort` utilities.

### Fixed

- **OpenAPI `NodeMetadata` aligned with the `node_type_id` rename.** Follow-up to beta.5: the spec's `NodeMetadata` now references `node_type_id` consistently (the bundled spec shipped in the package was regenerated).

### Docs

- **`maxRetries` added to the reserved config-property table.**

## [2.0.0-beta.5] - 2026-06-20

Fifth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release is a node-identity cleanup: node components now derive their instance id from the canonical `id` prop SvelteFlow already passes, dropping the duplicate `data.nodeId` copy and its load-time healing, and the node-_type_ entity id is renamed `metadata.id` → `metadata.node_type_id` to disambiguate it from the instance id. Six node components were also moved off the type-erasing `$props<T>()` onto a typed `interface Props`, which surfaced and fixed latent config-access errors in `ToolNode`.

### Breaking Changes

- **Node-type entity id renamed `metadata.id` → `metadata.node_type_id`.** The node-type entity id collided conceptually with the node _instance_ id; it is now `metadata.node_type_id` to disambiguate the two. It is a server-owned wire field, so the library preserves the snake_case name as a non-opinionated passthrough — adapters, the command type-map, connection validation, and the dynamic-schema paths were all updated to match. Consumers reading `metadata.id` for the node type must read `metadata.node_type_id`. **Backend impact:** the `GET /nodes` response and `metadata` blocks in persisted workflows must now use `node_type_id`; the OpenAPI spec (`NodeMetadata`) and the bundled spec shipped in the package were updated accordingly.
- **Dropped the duplicate `data.nodeId` field.** Node components now derive their id from the canonical `id` prop that SvelteFlow already passes to every node, instead of a copy stored in `data.nodeId`. Handle ids, config-open callbacks, and status overlays read `id` directly. The field and its load-time "healing" are gone, so an intact graph can no longer look corrupted from a missing copy. `WorkflowNode.data.nodeId` was also removed from the OpenAPI spec.

### Changed (internal — no API change)

- **Six node components typed properly.** The node components that used `$props<T>()` — which returns `any` and silently disabled type-checking — now declare an `interface Props` with `let props: Props = $props()`. This surfaced and fixed latent config-access errors in `ToolNode`.

## [2.0.0-beta.4] - 2026-06-13

Fourth 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release is mostly an internal design-system consolidation pass — new shared `Button` / `IconButton` / `Input` / `Select` / `Textarea` primitives route every control through the `base.css` class system as the single source of truth, so themes (including Drafter) style fields and buttons consistently. User-visible changes are a navbar `end` snippet for embedding custom trailing controls, a new `--fd-control-radius` theming token, a range-slider fill fix, and opaque Drafter buttons. The archived Astro docs site is retired in favor of the Mintlify docs at `flowdrop.mintlify.app`.

### Added

- **`end` snippet on the navbar.** A new `end` snippet prop renders custom trailing content in the navbar (before the settings gear), letting consuming apps inject their own controls — e.g. a theme toggle — without forking the navbar.
- **`--fd-control-radius` theming token.** Form controls (inputs, selects, textareas, the array action buttons, fieldset/checkbox-group/config-form borders) now read their corner radius from `--fd-control-radius`, so themes can tighten field corners independently of cards and panels. Drafter sets it to `2px` for its crisp blueprint look; other themes inherit the existing radius.

### Fixed

- **Range slider fill now tracks the thumb center.** The colored fill measured 0–100% of the raw track width while the browser keeps the thumb inside the track, so the fill and thumb drifted apart — worst at the extremes and visible on load. The fill now mirrors the thumb's actual travel (`thumb/2` to `100% − thumb/2`) via a new `--fd-range-fill` calc, with the thumb size tokenized.
- **Drafter buttons are opaque and flat.** Several buttons in the Drafter skin (file-upload node config, canvas toggles) rendered with translucent backgrounds and read as see-through; they are now flat and opaque.

### Changed (internal — no API change)

- **Shared form-control and button primitives.** New typed `Button`, `IconButton`, `Input`, `Select`, and `Textarea` wrappers sit over the existing `.flowdrop-btn*` / `.flowdrop-input*` / `.flowdrop-btn--icon*` classes in `base.css`, making it the single source for control look (`:disabled` is the only muted state). `ThemeToggle`, the config form, sidebar search, the node swap picker, `FormArray` move/delete buttons, `InputCollector`, and the playground inputs were migrated onto them, dropping their hand-rolled, duplicated CSS. The primitives are internal (not exported), so their APIs aren't frozen before GA; public component prop APIs (e.g. `ThemeToggle`) are unchanged.
- **`EditorStatusBar` extracted onto the shared button system.** The endpoint-error banner — previously inline in `App.svelte` with its own button CSS and a centered `80rem` layout — is now an `EditorStatusBar` component that routes actions through the `Button` primitive, spans the editor chrome flush, and uses a proper `CloseIcon` for dismissal. Added Storybook stories for `Button` and `EditorStatusBar`.
- **Navbar control heights from one token.** Three hardcoded `height: 2.5rem` rules now use `var(--fd-size-btn-min)`, sharing a single source of truth with `.flowdrop-btn`.
- **Extracted shared logic flagged by the duplication review.** `connections.ts` gains a shared `detectCycles()` (used by both `hasCycles` / `hasInvalidCycles`); `svelte-app.ts` extracts a `configureInstance()` shared by `mountFlowDropApp` / `mountWorkflowEditor`; and `FormField` / `FormFieldLight` share a `resolveBaseFieldType()` for the basic-type switch (with a unit test pinning resolution order) while keeping the deliberate full/light rendering split for the bundle-guard contract. No behavioral change.

### Docs

- **Retired the archived Astro/Starlight docs site (`apps/docs`)** and its docker-publish workflow; the Mintlify site at `flowdrop.mintlify.app` is canonical. All live documentation links (README, AGENTS, quick-start, i18n guide, API README, dev playground navbar, docker-playground landing, interrupt-feature doc) were repointed there. `apps/api-docs` is kept only to back the `api:lint` / `api:bundle` tooling and CI. Corrected the local dev-server port reference to the recommended Express demo.

## [2.0.0-beta.3] - 2026-06-12

Third 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. This release finishes the navbar/theme defaults pass started in beta.2 (navbar opt-in everywhere, light as the default theme, the FlowDrop wordmark in the header), adds the **Drafter** blueprint theme with per-theme canvas grids, and lands a keyboard-navigation and focus-ring overhaul alongside the 20px node-grid alignment.

### Breaking Changes

- **`mountPlaygroundApp` / `<PlaygroundApp>` no longer render the navbar by default.** `showNavbar` now defaults to `false`, matching `mountFlowDropApp` / `<App>` — so every mount path is navbar-off by default and embedding FlowDrop into a page that already has its own header never double-stacks a header. Pass `showNavbar: true` to opt back into the FlowDrop navbar (logo, branding, settings modal) when FlowDrop owns the whole page.

### Added

- **Drafter blueprint theme.** A third built-in editor theme (`'drafter'`), shipping light + dark variants: a blueprint aesthetic with a soft mint canvas, a subtle emerald line grid, and translucent green-tinted flat nodes. Data-type port colors and category icon colors are left untouched so they keep popping against the muted draft surface. Selectable from the Settings → UI Theme picker; the `FlowDropSkinName` / theme / skin name unions gain `'drafter'`.
- **Per-theme canvas grid.** A new `FlowDropGridVariant` type (`'dots' | 'lines' | 'cross'`) and `themeConfig.canvas.grid` config let any theme drive the editor's background grid (previously hardcoded to dots). The grid pattern color is the `--fd-grid-pattern-color` token, whose default matches xyflow's dot color, so the default/minimal themes render unchanged. `resolveTheme` now merges `config.canvas` alongside `config.sidebar`.
- **`features.builtinEditors` opt-out.** The built-in markdown/code/template editors are batteries-included in the full editor by default. Pass `features: { builtinEditors: false }` to `mountFlowDropApp` (or `builtinEditors: false` to `mountWorkflowEditor` / `<WorkflowEditor>`) to skip registering them — keeping the textarea fallback or leaving room to register your own field components via `instance.fields.register(...)`. The corrected fallback hint now points at the registry-scoped API (`registerMarkdownEditorField(instance.fields)`).
- **FlowDrop wordmark logo in the navbar.** The header now renders the FlowDrop wordmark in place of the plain text title.

### Changed

- **The default theme preference is now `'light'` (was `'dark'`).** `DEFAULT_THEME_SETTINGS.preference` was hardcoded to `'dark'`, so any embed with no persisted theme choice rendered dark. Embeds now default to light; hosts that want dark by default should set the preference explicitly.
- **Editor / node / chrome surface tokens are scoped per surface,** refining how themes (including Drafter) tint the canvas, nodes, and surrounding chrome independently.

### Fixed

- **Nodes are a single tab stop again.** The node config (gear) button sat in the tab order, so leaving a node required a second `Tab` press. The gear button is removed from the tab order (it stays mouse/Enter-activatable), and node focus defers to xyflow's own node focus — Tab now moves one node per press. `nodesFocusable` redundancy was removed to eliminate the duplicate stop.
- **The full editor renders markdown/code/config editors out of the box again.** The beta.2 light-entry split made the heavy form editors opt-in everywhere, which inadvertently left `<WorkflowEditor>` / `<App>` / the playground showing the "Editor component not registered" textarea fallback for node config fields with `format: 'markdown' | 'code' | 'template'`. The full editor now registers the built-in editors on its own instance's field registry on mount. Registration uses a dynamic `import()`, so the chunks stay code-split (loaded lazily) and the light `/editor` static bundle is unaffected — the bundle guard still passes. The standalone `@flowdrop/flowdrop/form` primitive is unchanged and remains opt-in.
- **`<App navbarActions>` accepts the full `NavbarAction` shape.** The component prop was typed with an inline subset that silently dropped `external` and `group`, even though the underlying `<Navbar>` (and the `mountFlowDropApp` option) already supported them. It now uses the canonical `NavbarAction` type, so external-link and grouped actions type-check through the component as they always did through the mount API.
- **The node header no longer shows a top-accent line.**

### Changed (internal — no API change)

- **One centralized focus ring across the whole component library.** New `--fd-ring-width` / `--fd-ring-offset` tokens and a single `.flowdrop-root :focus-visible` rule in `base.css` replace ~200 lines of component-local focus CSS (mismatched outlines, hardcoded `rgba(59,130,246)` box-shadow glows, `color-mix` rings) removed across 41 files. CodeMirror editors in `overflow:hidden` containers use a `:focus-within` ring (outline paints outside the box and would clip); range-input thumbs ring on the parent.
- **Extracted shared `NodeConfigButton` and `CanvasIconButton` components,** replacing per-node config-button and per-canvas floating-button duplication (including an inline-SVG cog) with one keyboard-correct implementation each.
- **Node geometry converted from `rem` to `px` and snapped to a 20px grid** across all eight node types — header, port rows (fixed 60px), icon sizes, paddings, gaps, and font sizes — so nodes stay aligned to the canvas coordinate grid regardless of the host's root font-size.
- **The code / markdown / template editors now rest on the shared input surface** instead of carrying their own background.

## [2.0.0-beta.2] - 2026-06-09

Second 2.0 beta, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). This release tightens the 2.0 package boundaries, finishes `AuthProvider` propagation across the editor and playground runtime surfaces, and adds a regression guard for light-entry bundle size.

### Breaking Changes

- **Heavy dependencies no longer leak into the light entries.** Three exports moved so that `@flowdrop/flowdrop/core` and the light `@flowdrop/flowdrop/form` never statically pull CodeMirror, `marked`, DOMPurify, or `@xyflow/svelte` (enforced by a new CI bundle guard, see below):
  - `sanitizeHtml` moved from `@flowdrop/flowdrop/core` to `@flowdrop/flowdrop/display` (it is DOMPurify-backed; `/core` is the zero-heavy-dep entry).
  - `FormFieldFull` moved from `@flowdrop/flowdrop/form` to `@flowdrop/flowdrop/form/full` — it statically bundles every editor (CodeMirror), so keeping it in the light `/form` entry pulled CodeMirror into every `SchemaForm` import. The `FormField` exported from `/form` remains the registry-based light factory.
  - Service singleton _instances_ (`playgroundService`, `interruptService` from `/playground`; `nodeExecutionService` from `/editor`; `agentSpecExecutionService` from `/core`) are no longer exported — they were constructed eagerly at import time, pulling the service and its dependencies into the entry's static graph. The classes (`PlaygroundService`, `InterruptService`, `NodeExecutionService`, `AgentSpecExecutionService`) remain; call `getInstance()` for the shared instance. See [MIGRATION-2.0.md section 4](./MIGRATION-2.0.md#keeping-heavy-dependencies-out-of-the-light-entries).

### Changed (internal — no API change)

- `SchemaForm`, `ConfigForm`, and the UISchema renderer now use the registry-based light `FormFieldLight` internally, so importing `SchemaForm` no longer statically pulls CodeMirror (heavy editors stay opt-in via `/form/code` and `/form/markdown`).
- Built-in node **type metadata** (aliases, `resolveBuiltinAlias`, `isBuiltinType`) split into a component-free `registry/builtinNodeTypes` module so `/core`'s node-type utilities no longer drag in the node components (and transitively `marked`/DOMPurify).
- `utils/edgeStyling` and the `ConnectionLineType` reference in `types/index.ts` use type-only imports of `@xyflow/svelte`, removing the runtime `@xyflow/svelte` dependency from the headless command DSL reachable from `/core`.

### Added

- **Bundle-size guard (`pnpm run check:bundle`)** and a CI workflow that walk each published entry's static import graph and fail if a heavy dependency (CodeMirror, `@xyflow/svelte`, `marked`, DOMPurify) becomes statically reachable from a light entry (`/core`, `/form`, `/editor`). Dynamic `import()` — how `/form/code` lazy-loads CodeMirror — is intentionally ignored.
- **500-node editor render benchmark.** The e2e performance suite now includes a large trigger-chain workflow fixture so regressions in large-canvas rendering show up before release.

### Fixed

- **`AuthProvider` now reaches all documented runtime surfaces.** Playground, chat, interrupt, settings, editor, and pipeline requests now consistently route through the configured provider, including standalone playground mounts and the editor/pipeline views that previously dropped auth headers on secondary requests.
- **Theme skin tokens clear when switching back to the default skin.** Returning from a custom/base skin to the default theme no longer leaves stale CSS custom properties behind.

### Changed

- **`AuthProvider` request handling is centralized.** Services now share the `fetchWithAuth` path, and the public provider interface is slimmer while preserving bearer, API-key, custom-header, and callback authentication behavior.

## [2.0.0-beta.1] - 2026-06-07

Pre-release of 2.0.0, published under the npm `beta` dist-tag (`npm install @flowdrop/flowdrop@beta`). `latest` remains 1.15.0 until 2.0.0 GA. See [MIGRATION-2.0.md](./MIGRATION-2.0.md) for the upgrade guide.

### Breaking Changes

- **Module-level store APIs removed — instances are the API.** The ~95 module-level functions that delegated to the page-default instance (`getWorkflowStore`, `workflowActions`, `historyService`, `getMessages`, `playgroundActions`, `getCategories`, `getHistoryState`, the whole get*/set*/actions surface of `@flowdrop/flowdrop/editor` and `@flowdrop/flowdrop/playground`) are gone. Every mount handle now exposes its state container: `mountFlowDropApp(...).instance` — so `workflowActions.addNode(...)` becomes `app.instance.workflow.actions.addNode(...)`, `historyService.undo()` becomes `app.instance.history.undo()`. Inside components, `getInstance()` is unchanged (including the browser fallback that makes single-editor embeds work without a provider). The `PlaygroundStore`, `InterruptStore`, and `PortCoordinateStore` classes are newly exported for hosts constructing state manually. Settings remain page-global by design.
- **localStorage keys are instance-scoped.** The page-default instance writes `flowdrop:draft:default:<workflowId>` (was `flowdrop:draft:<workflowId>`) and `fd-pipeline-panel-open:default` (was bare). Existing data migrates automatically on first read — drafts in progress survive the upgrade. Only hosts reading the keys directly need to update; `clearAllDrafts()` still matches everything under `flowdrop:draft:`.
- **v1.8-deprecated message props removed.** `SchemaForm` loses `saveLabel`/`cancelLabel`, `AIChatPanel` loses `placeholder` — use the `messages` mount option (`messages.form.schema.save`/`.cancel`, `messages.chat.placeholder`). The `warnDeprecatedProp` helper is gone. `FormToggle.onLabel`/`offLabel` and `FormArray.addLabel` were **un-deprecated** instead: they express per-instance labels the global messages system cannot (a visibility toggle's "Hidden"/"Visible", a schema-derived "Add Header" button) and are now documented overrides.
- **`ChatPanel` loses `showChatInput`, `showRunButton`, `showLogs`.** ChatPanel is the conversational surface — view-only feeds use the `MessageStream` primitive directly or `ControlPanel` (which keeps both flags as supported config); log visibility is store-managed (`fd.playground.setShowLogs`). The orphaned message keys `playground.states.{viewOnlyTitle,viewOnlyText,readyTitle,readyText}` are removed with the branches that read them.
- **`mountWorkflowEditor` options:** `workflow` now actually loads the workflow (1.x accepted and silently ignored it); `nodes` is removed (it fed a prop the editor never read — use `mountFlowDropApp` to pre-seed node metadata).
- **`mode` prop replaces `readOnly` + `lockWorkflow`** on `<App>`, `<WorkflowEditor>`, and the `mountFlowDropApp` options bag. The new prop/option is `mode?: 'edit' | 'readonly' | 'locked'` (default `'edit'`). In 1.x the two booleans gated the exact same interactions (node drag/connect/select, proximity-connect, node swap, bottom console panel) and were always combined as `!readOnly && !lockWorkflow`, so every combination collapsed to "edit" or "fully disabled" — there was no orthogonal behavior to lose. `'readonly'` and `'locked'` behave identically today; the two names are preserved as distinct intents for future differentiation. Mapping: `readOnly` → `mode="readonly"`, `lockWorkflow` → `mode="locked"`. See [MIGRATION-2.0.md section 6.2](./MIGRATION-2.0.md#62-mode-prop-replaces-readonly--lockworkflow).
- **`<App>` event handlers are flat props.** The `eventHandlers={{ … }}` object prop on the `<App>` _component_ is replaced by individual `on*` props (`onBeforeSave`, `onAfterSave`, `onSaveError`, `onApiError`, `onWorkflowLoad`, `onBeforeSwap`, `onAfterSwap`), consistent with every other component. The `mountFlowDropApp` / `mountPlayground` options bag is **unchanged** — keep passing the grouped `eventHandlers` object; the mount functions wire `onDirtyStateChange`/`onWorkflowChange` into the instance store, call `onBeforeUnmount` on teardown, and forward the rest to `<App>`'s flat props. See [MIGRATION-2.0.md section 6.3](./MIGRATION-2.0.md#63-app-event-handlers-are-flat-props).
- **API access is instance-scoped (`fd.api`).** The module-level API singleton in `services/api.js` is removed: `setEndpointConfig()`, `getEndpointConfig()`, `nodeApi`, `workflowApi`, and the `api` aggregate are gone. Each instance owns an `ApiContext` at `fd.api` holding the endpoint config + auth provider and lazily building an `EnhancedFlowDropApiClient` (`fd.api.client`); `mountFlowDropApp`/`mountPlayground`/`<App>` call `fd.api.configure(config, authProvider)` for you. Services that read the singleton (playground, interrupt, chat, node-execution, dynamic-schema, variable) now take the endpoint config as their first argument — pass `fd.api.config`. See [MIGRATION-2.0.md section 2](./MIGRATION-2.0.md#2-api-access-is-instance-scoped-fdapi).
- **`EndpointConfig.auth` removed — use an `AuthProvider`.** The `auth` block on `EndpointConfig` (and its header-injection branch) is gone; authentication is supplied exclusively through an `AuthProvider` passed to the mount/`<App>` `authProvider` option (or `fd.api.configure(config, provider)`). `StaticAuthProvider` covers the former static-token cases one-to-one (`bearer`/`api_key`/`custom`); `NoAuthProvider` is the `{ type: 'none' }` replacement (or omit `authProvider`).
- **Port compatibility is instance-scoped.** `initializePortCompatibility()`, `getPortCompatibilityChecker()`, and `isPortCompatibilityInitialized()` are removed. Each instance owns a `PortCompatibilityChecker` at `fd.portCompatibility`, seeded with `DEFAULT_PORT_CONFIG` and re-initialized by mount from the backend's port config. The standalone connection helpers (`validateConnection`, `getPossibleConnections`, `getConnectionSuggestions`) now take the checker as their first argument.
- **Registries are instance-scoped — importing the editor registers nothing.** The node/field/format registries move off module singletons onto the instance (`fd.nodes`, `fd.fields`, `fd.formats`), each seeded in its constructor from read-only builtin definitions. The editor barrel's builtin-node side-effect import is gone and `package.json` `sideEffects` is now CSS-only (`["**/*.css"]`). The singleton consts `nodeComponentRegistry`/`fieldComponentRegistry`/`workflowFormatRegistry` and the module functions `registerCustomNode`/`createFlowDropPlugin`/`registerFlowDropPlugin` (and `plugin.ts`) are removed — register against the instance: `fd.nodes.registerCustom(...)`, `fd.fields.register(...)`, `createPlugin().register(fd.nodes)`. The heavy form-field installers (`registerCodeEditorField`, `registerMarkdownEditorField`, template) now take the target registry explicitly and re-check registration after their dynamic import resolves; category color/icon helpers take a `CategoriesStore` parameter. `BaseRegistry` gains a `$state` version counter so `$derived` reads invalidate on late (post-mount) registration. See [MIGRATION-2.0.md section 3](./MIGRATION-2.0.md#3-registries-are-instance-scoped--importing-the-editor-registers-nothing).
- **Barrel de-duplication — one export, one home.** The editor barrel no longer re-exports the playground surface (`Playground`, `PlaygroundModal`, `ChatPanel`, `SessionManager`, `InputCollector`, `ExecutionLogs`, `MessageBubble`, `PlaygroundService`, `playgroundService`, `PlaygroundStore`) — import them from `@flowdrop/flowdrop/playground`. The display barrel no longer re-exports `marked` — depend on `marked` directly (`npm install marked`).
- **The main entry is a minimal front door.** `@flowdrop/flowdrop` no longer `export *`s the whole library; it exposes only the bootstrap surface (`App`, `mountFlowDropApp`, `unmountFlowDropApp`, `createFlowDropInstance`, `getInstance`, `provideInstance`, `createEndpointConfig`, `defaultEndpointConfig`, `NoAuthProvider`, `StaticAuthProvider`, `CallbackAuthProvider`, plus core bootstrap types). Every other name moves to its owning sub-module (`/editor`, `/form`, `/playground`, `/display`, `/core`, `/settings`) — see the import map in [MIGRATION-2.0.md section 4](./MIGRATION-2.0.md#4-barrel-de-duplication-and-the-slim-main-entry). Tightens tree-shaking: importing `App` no longer pulls the form/display/playground/settings barrels into the bundle.
- **Workflow `metadata` is required; `metadata.version` → `metadata.schemaVersion`.** The `metadata` object is now required on the `Workflow` type and its `version` field is renamed to `schemaVersion`, disambiguating the document _format_ version from `NodeMetadata.version` (the node-type version, unchanged) and from any host-tracked revision number. Stored 1.x JSON heals automatically on load — `WorkflowStore.initialize` and `WorkflowAdapter.importWorkflow` populate missing metadata with defaults (`schemaVersion` from `WORKFLOW_SCHEMA_VERSION`) and copy legacy `version` → `schemaVersion` before dropping the old key; healing is idempotent and round-trip stable. The Agent Spec export's namespaced `flowdrop:version` key is unchanged (its source is now `metadata.schemaVersion`). The published JSON Schema (`@flowdrop/flowdrop/schema`) reflects the rename: `WorkflowMetadata.required` is `[schemaVersion, createdAt, updatedAt]`. Hosts reading workflow JSON directly should read `metadata.schemaVersion`. See [MIGRATION-2.0.md section 5](./MIGRATION-2.0.md#5-workflow-metadata-is-required-and-version--schemaversion).

### Deferred to a future release

- **Navbar snippet composition.** Replacing the `showNavbar`/`navbarTitle`/`navbarActions`/`showSettings`/`showStatus`/`showSettingsSyncButton`/`showSettingsResetButton` prop cluster with a single composable navbar snippet is a design exercise rather than a mechanical rename, and is deferred to 2.1/3.0. The individual flags are unchanged in 2.0.

### Changed (2.0)

- `fd.fields.register()` warns in dev when overwriting an existing field type. Overwriting remains supported (replacing a built-in field is legitimate); the warning exists for the accidental-duplicate case.
- Internal `DEV` gates use `esm-env` instead of `import.meta.env`, removing the package's implicit assumption of a Vite host (and the svelte-package build warning).

### Added

- **Multiple FlowDrop instances per page.** Previously all editor state lived in module-level singleton stores — mounting a second editor shared (and clobbered) the first one's workflow, undo/redo history, playground sessions, and callbacks; `destroy()` on one broke the survivor. Every mount now creates an isolated `FlowDropInstance` state container (workflow, history, playground, interrupts, categories, port coordinates, pipeline-panel state) provided to the component tree via Svelte context. The first `mountFlowDropApp`/`mountWorkflowEditor` call without the new `instanceId` option becomes the _page-default instance_ — the one `getInstance()` resolves to for single-editor embeds, with storage under the `default` scope (`flowdrop:draft:default:<workflowId>`; 1.x bare keys migrate on first read — see Breaking Changes). Additional mounts get auto-generated ids (`fd-1`, `fd-2`, …) and their own storage scope (`flowdrop:draft:<instanceId>:<workflowId>`); pass an explicit `instanceId` whenever mounting more than one editor with drafts enabled. The Svelte components (`App`, `WorkflowEditor`, `Playground`, `PlaygroundStudio`, `PlaygroundModal`, `PlaygroundApp`) accept an optional `instance` prop, and `@flowdrop/flowdrop/editor` newly exports `createFlowDropInstance`, `getDefaultInstance`, `getInstance`, `provideInstance`, `FLOWDROP_INSTANCE_KEY`, the `FlowDropInstance`/`CreateInstanceOptions` types, and the `WorkflowStore`/`HistoryStore` classes. The playground mounts take `instanceId` too — session/message _state_ is isolated, though the live-polling timer remains page-global (one active poller; use `pushMessages()` with your own transport for concurrent live updates). Still page-global by design: theme and settings (including the console/sidebar/bottom-panel UI toggles). Port-compatibility config and API endpoint config, page-global when this feature was first built, are instance-scoped as of 2.0 (`fd.portCompatibility`, `fd.api` — see Breaking Changes). As part of this work, modal/listbox/settings-tab DOM ids are generated per component instance (`$props.id()`), fixing duplicate-id a11y violations — plus a pre-existing `aria-labelledby` that pointed at a nonexistent settings-tab id. SSR note for SvelteKit consumers: the default instance is browser-only (server renders get a fresh per-render instance via the provider components), which also eliminates a cross-request state-leak hazard the old module-level stores carried.
- **Configurable draft storage backend — `draftStorage` mount option**: workflow drafts (which include node configuration values, potentially secrets) previously always landed in `localStorage`, where they persist on the device even after the tab or browser is closed. The new `draftStorage` option on `mountFlowDropApp` accepts `'local'` (default, unchanged behavior), `'session'` (tab-scoped `sessionStorage` — cleared on tab close, at the cost of crash-and-reopen recovery), or a custom `DraftStorageAdapter` (`getItem`/`setItem`/`removeItem`/`keys`). The adapter interface is **synchronous** — it suits in-memory stores and write-through caches; async backends (IndexedDB, network) need a sync cache in front. The resolved adapter is **captured per mount** (and per `DraftAutoSaveManager`), so multiple FlowDrop instances on one page can use different backends without interfering; the standalone helpers (`saveDraft`, `loadDraft`, `clearAllDrafts`, …) default to the most recent mount's backend and now accept an explicit adapter argument. `setDraftStorage`/`getDraftStorage`/`resolveDraftStorage` and the adapter types are exported from `@flowdrop/flowdrop/editor`. Note neither built-in backend protects against same-origin script access (XSS) — for secrets, prefer `features.autoSaveDraft: false` or an in-memory adapter.
- **End-user draft opt-out — "Store Drafts in Browser" behavior setting** (`behavior.storeDraftsInBrowser`, default `true`): a user-facing toggle in the settings panel's Behavior tab that gates all draft writes at runtime — including the key migration after a workflow's first save — and removes the current draft when switched off. The setting description warns that drafts may stay stored on the device even after the tab or browser is closed. Applies per tab: already-open tabs read settings at load time and keep writing drafts until reloaded. Hosts can pre-seed it via the `settings` mount option like any other setting.
- **`NavbarAction.group` — clustered flyout dropdown items**: an optional `group?: string` on `NavbarAction`. Items sharing a group cluster under a labeled header (preceded by a divider) inside the flyout dropdown; ungrouped items render first, and group order follows first occurrence in the source array. Ignored in split mode (the inline button row).
- **Playground session-UI config flags — `showNewSessionButton`, `showSessionList`**: added to `PlaygroundConfig`, and the previously orphaned `showSessionHeader` (lost in the 3-pane refactor) is re-wired to the current `ControlPanel` header. Defaults preserve existing behavior; combine the flags to lock a playground embed to a single session without exposing session-switching UI.
- **Microsecond-precision job durations across pipeline views.** A new `formatMicroseconds` helper (`src/lib/utils/duration.ts`) mirrors the backend `Duration::formatMicroseconds()` tiers (`150µs`, `2.5ms`, `1.23s`, `2m 30s`, `1h 30m`) so the playground and the Drupal admin pages render identical values. All pipeline views prefer the orchestrator-stamped `execution_time_us` from job payloads and fall back to the legacy second-granularity timestamps for jobs that predate the metadata stamp: the table view gains a right-aligned Duration column, kanban cards show a duration chip, and the canvas node-status overlay (current run + history) upgrades to µs when available. `NodeJobExecution.executionTimeUs` and `NodeExecutionInfo.lastExecutionDurationUs` are added as optional fields (additive, non-breaking).
- **Pipeline table rows expand into full job details.** The per-job detail panel now shows the completed timestamp, retry count (`retryCount` / `maxRetries`, shown only when retries occurred), and collapsible pretty-printed **Input data** / **Output data** sections (`input_data` / `output_data` from the job payload; empty objects and arrays are treated as "nothing to show").

### Changed

- **Playground `ControlPanel` starts at minimum height**: the initial `controlPanelHeight` drops from 280 to 140 (the floor of the existing clamp), giving the `ExecutionConsole` more room by default. The draggable resizer is unchanged — users can still expand the pane.
- **i18n: "Sessions" label renamed to "Session"**: singular reads more naturally given that most playground configurations focus on a single active session. Hosts overriding `messages` should update the corresponding key.
- **Dead interaction plumbing removed (internal).** Sidebar node items no longer carry `role="button"`/`tabindex` and no-op click/keydown handlers — they are drag-only and now present as plain list items (`role="list"`/`listitem`) to assistive tech. The internal `SwapMappingEditor` loses its accepted-but-ignored `checker` prop. The port coordinate store mutates a single `SvelteMap` in place (fine-grained per-key reactivity) instead of replacing the whole map per update. None of these are part of the documented API.

### Fixed

- **The theme light/dark preference is no longer reset on every page load.** Hosts passing a `settings` mount option (`mountFlowDropApp({ settings: { theme: { preference: … } } })`) reported that a user's light/dark choice "never persisted" — it reverted to the host default on each reload. `initializeSettings({ defaults })` merged the host defaults _over_ the user's saved snapshot and re-wrote it, so the host default always won. Precedence is now `DEFAULT_SETTINGS < host defaults < persisted snapshot`: host defaults seed only the values a user has never saved, and seeding no longer eagerly writes to storage (it stays user-driven, written by real changes). `initializeTheme()` is idempotent, now subscribes to the system `prefers-color-scheme` so `'auto'` tracks the OS live, and `<App>` applies the persisted `data-theme` on mount — restoring it for hosts rendering `<App>` directly, where previously only the mount helpers did.
- **Backspace-deleting a node no longer navigates the page back in embedded WebKit.** SvelteFlow's key handler deletes selected elements on Backspace but doesn't `preventDefault()`, and raw WebKit (unlike desktop Safari's UI layer) still ships the legacy "Backspace = history back" default action — so deleting a node in a WebKit-embedded host navigated away from the editor mid-delete. `WorkflowEditor` now suppresses the default for Backspace/Delete keydowns originating inside the flow canvas (inputs and contenteditable are exempt, and host-page keystrokes outside the editor are untouched). Also resolves the five long-standing webkit e2e failures, which were this bug: the test browser navigated to `about:blank` and every subsequent assertion timed out.
- **`SchemaForm` and `ConfigForm` work standalone and under SSR.** Both are documented as standalone-capable containers, but their leaf `<FormField>`s resolve the FlowDrop instance from context — a bare embed outside `<App>`/`<WorkflowEditor>` worked only via the browser's page-default fallback, and server-side rendering threw. Both forms now self-provide an instance (`provideInstance()`): nested usage reuses the ancestor's instance, bare browser usage gets the shared page-default, and a server render gets a fresh per-render instance with no cross-request leakage.
- **The documented `height`/`width` mount options now actually size the editor.** `mountFlowDropApp({ height: '600px' })` (and the same props on `App`) were accepted, forwarded, and ignored — the layout root was hardcoded to `height: 100vh; width: 100%` in CSS, which happens to match the prop defaults, so default usage never revealed the gap. `MainLayout` now exposes `height`/`width` props (CSS length strings, or numbers treated as pixels) applied via `--layout-height`/`--layout-width` custom properties, and `App` passes them through. Consumers who worked around this by sizing a wrapper element are unaffected — `height: '100%'` resolves against the wrapper as before.
- **`WorkflowEditor` drops six props it never read: `nodes`, `height`, `width`, `isConfigSidebarOpen`, `selectedNodeForConfig`, `closeConfigSidebar`.** All six were accepted and silently ignored — node metadata flows through the instance store, sizing belongs to `App`/`MainLayout` (see above), and the config sidebar is owned by `App` (`openConfigSidebar`, which `WorkflowEditor` does use, is kept). Passing the removed props was always a no-op, so runtime behavior is unchanged; TypeScript consumers passing them will now get a compile error naming the prop instead of silence. `NodeStatusOverlay`'s previously-unused `nodeId` prop is now rendered as a `data-node-id` attribute on the overlay root, giving tests and host pages a stable per-node selector.
- **Documented form props that were silently ignored now work.** Three `ConfigProperty` options documented in the OpenAPI schema (and 1.14.0 changelog) were accepted by their components and never used: `spellChecker` now toggles browser spellcheck on the markdown editor's CodeMirror content, `required` is now set on the range field's input, and `placeholder` is now shown inside the template editor while the document is empty (the separate `placeholderExample` block below the editor is unchanged).
- **Command Console `swap` no longer produces a node whose edges vanish from the canvas.** `executeSwap` hand-assembled the replacement node's `data` without `nodeId` — but node components derive their handle IDs from `data.nodeId`, so the swapped node rendered with zero handles and SvelteFlow silently dropped every edge anchored to it. The entity, status bar count, and pipeline execution all stayed correct, making an intact graph look corrupted. The replacement node now carries `data.nodeId` like palette-added nodes, and `WorkflowStore.initialize()` heals any legacy node missing it (`nodeId = node.id`) on load, so previously-swapped workflows repair themselves on next open.
- **Swap preserves every edge on multi-connection ports (e.g. tool fan-ins).** Port matching claimed a new-node port per _edge_ instead of per _old port_, so on a port with N edges (a `tools` fan-in, an output fan-out) only the first survived — the rest found the port "used" and were dropped or fuzzily rewired. Matches are now memoized per old port: all edges sharing an old port map to the same new port, while two _different_ old ports still can't claim the same new port. Applies to `computeSwapPreview` and `computeSwapPreviewWithOptions` (including the strategy/override cascade).
- **Swap port matching is exact-only — the fuzzy dataType fallback is removed.** The third matching pass ("first available port with compatible dataType") silently rewired edges to the wrong port when the right one was taken (e.g. a `text` output edge coming back as `assistant_message`). Matching is now exact port-ID, then exact name (case-insensitive); an edge whose port has no exact counterpart is dropped and reported rather than mis-wired.
- **`swap` command output names each dropped edge.** The summary now reads `(2 edge(s) dropped: node.1:text → node.2:message, …)` instead of a bare count. The inline list caps at 5 (`… and N more`); the full list is always available on `SwapNodeResultData.droppedEdgeDetails` for programmatic consumers. Internally, `computeSwapPreview` is now a thin wrapper over `computeSwapPreviewWithOptions` — one matching algorithm instead of two parallel copies.
- **Skipped node status preserved on the playground canvas overlay**: skipped nodes rendered as "Completed" and flickered between the two labels as fetches resolved, because two paths wrote node `executionInfo.status` — `WorkflowEditor`'s own fetcher (correct) and a parallel `nodeStatuses` prop through `App` that collapsed skipped/paused/interrupted into a 4-value enum. The parallel channel is removed; `WorkflowEditor.loadNodeExecutionInfo()` is now the single writer (signaled via `refreshTrigger`) and is self-canceling so the `pipelineId`-change and `refreshTrigger`-bump callers can't race.
- **AI Assistant batch no longer discarded wholesale on a single bad command.** Since 1.10.0, if _any_ command in an approved batch failed to parse (e.g. a low-quality model emitting a multiline `set` without a closing `"""`), the entire batch was refused upfront and auto-retry was skipped — so nothing applied and the assistant never tried to correct itself, even when most commands were valid. `handleApproveCommands` now **isolates** unparseable commands and executes the healthy subset, restoring the long-standing "applied to a certain extent" behavior. The atomic rollback on _execution_ failure (1.5.0) is unchanged.
- **Parse failures now feed specific, actionable feedback back to the assistant.** A new `buildRetryFeedback` (extracted to `src/lib/chat/batchFeedback.ts`) reports _which_ command failed and _why_ — the exact parser reason and offending text — alongside the live workflow state. Auto-retry on parse errors is re-enabled because the model now gets a concrete, different correction target; the original "retry reproduces the same malformed shape" cascade only happened because the old generic ask never named the failing line. Still bounded by `MAX_AUTO_RETRIES` and gated by the `chatAutoRetry` setting.

## [1.15.0] - 2026-05-28

### Fixed

- **Dependent autocomplete preserves values on undo, redo, and external config replacement (#33)**: `FormAutocomplete`'s `params`-driven `$effect` used to fire `onChange('')` whenever a mapped dependency field changed, regardless of _who_ changed it. The child couldn't tell "user picked a new account" from "undo restored the old account" — so undoing a parent-field change cascaded a value-clear on the dependents, corrupting an otherwise valid snapshot. The clearing policy now lives in the parent form: `ConfigForm`/`SchemaForm` apply the cascade in `handleFieldChange`, which only runs on user-driven edits. Undo, redo, programmatic value replacement, and collaborative edits flow through `initialConfig` / `values` and bypass it. The reverted snapshot stays intact.
- **Dependent autocomplete preserves preloaded values on form load (#31)**: `SchemaForm` and `ConfigForm` previously initialised their internal values as `$state({})` and populated them from props via a post-mount `$effect`. A dependent `FormAutocomplete` (one declaring `autocomplete.params`) captured an empty form-values snapshot at mount, then saw the fingerprint flip from empty to populated when the parent effect ran, and fired `onChange('')` — wiping the dependent field's preloaded value. Form values are now a `$derived` over the `values` / `initialConfig` prop plus a separate `edits` `$state` map; children mount with the correct values already in place, so the spurious clear can't fire. The most visible symptom — opening a saved Jira `create_issue` node and losing the `issue_type` — is gone.
- **Undo/redo restored for committed config edits**: `ConfigForm.handleFormBlur` now discharges its `edits` buffer after the commit fires. Without this, the `edits` overlay would shadow the reverted `initialConfig` value after `historyService.undo()`, leaving the form showing the user's edit while the store held the undone value; the next field-blur then re-committed the stale edit, undoing the undo. The four-character fix (`edits = {}` after `onChange`) lets prop changes — from undo, redo, or any external source — flow through cleanly.

### Changed

- **`AutocompleteConfig.params` doc contract narrowed (technically behavioral, not API).** The TypeScript surface is unchanged — same type, same fields. What changes is _who_ clears the dependent value when a dependency moves: the parent form, only on user-driven edits via `handleFieldChange`. The component continues to abort in-flight fetches and invalidate cached suggestions on any dependency change. Consumers using `ConfigForm` or `SchemaForm` (the documented happy path) see no observable change on user-driven edits, only the bug fix on undo/redo. Consumers using `FormAutocomplete` standalone outside a FlowDrop form — already warned at mount when `params` is set without `flowdrop:getFormValues` context — need to handle dependent-value clearing themselves.
- **Behavior change: `values` prop reassignment no longer wipes in-flight edits.** The old merge-via-effect re-ran on every `values` reference change and overwrote any keys the user had edited. Edits are now preserved per-key across parent re-renders; only a `schema` reference change resets them. Consumers that relied on "reset the form by passing a new `values`" should instead change the `schema` reference or remount via `{#key resetCounter}<ConfigForm ... />{/key}`.
- **Behavior change: mid-typing undo shows the user's keystroke, not the reverted value.** Previously the merge effect wholesale-wiped `formValues` on every prop change, including reverts that arrived while the user was still typing — yanking the keystroke out from under them. The new design keeps the user's in-flight edit visible until they commit (blur) or discard focus. The store is correct either way; only the displayed value differs while focus is held.

## [1.14.0] - 2026-05-27

### Added

- **OpenAPI spec ships with the package** (`@flowdrop/flowdrop/openapi`): The full backend API spec is copied into `dist/openapi/v1/openapi.yaml` during packaging and exposed via the `@flowdrop/flowdrop/openapi` (and `/openapi/v1`) export, version-matched to the installed release. Consumers — and their AI assistants — can read the node-config (`ConfigProperty`), playground-message, and endpoint schemas without needing the monorepo or api.flowdrop.io. Still browsable at [api.flowdrop.io](https://api.flowdrop.io).
- **Editor-tuning properties documented in `ConfigProperty`**: `readOnly`, `height`, `darkTheme`, `autoFormat`, `showToolbar`, `showStatusBar`, `spellChecker`, and `placeholderExample` are read by the form renderer for the code/JSON, markdown, and template editor fields but were never declared in the OpenAPI schema. They are now documented, so consumers validating node config against the published spec no longer see them as unknown properties.
- **Pipeline nesting fields on playground messages — `parentPipelineId`, `rootPipelineId`**: `PlaygroundMessage` now carries authoritative lineage fields so clients can distinguish main-pipeline messages from nested sub-flow messages (the display-only `hierarchy` is not a reliable nesting signal). `parentPipelineId` is `null` for top-level messages; `rootPipelineId` equals the message's own `executionId` for main runs. A session's `executions` list is documented as containing main runs only.
- **Backward pagination for playground messages**:
  - API: `GET /playground/sessions/{sessionId}/messages` gains optional `before` (backward cursor) and `latest` (fetch the tail) query params plus a `hasOlder` response field. Additive and non-breaking — omitting them preserves the legacy oldest-first behavior.
  - Client: `getMessages` takes an options object (`since` / `before` / `latest` / `limit`), the messages response type gains `hasOlder`, and a `messagePageSize` config option is added.
  - UI: the chat loads the most recent page first and seeds polling from the newest sequence, then pages older messages on scroll-up via an IntersectionObserver sentinel that anchors the viewport so prepends don't shift the reading position.

### Changed

- **Main pipeline kept in focus; sub-flows excluded from the run-switcher**: Runs are classified from their messages' `parentPipelineId`; the sidebar stays on the most recent main run and sub-flow executions are excluded from the run-switcher (selecting one can't render its own graph, so listing them was dead UI). A new main run auto-follows by clearing the pin. All still-running executions are marked terminal when the session ends, since sub-flows mean a session can track more than one execution at once.

### Fixed

- **Playground message-load races**: `loadSession` is guarded against stale concurrent loads, an older-message page is dropped if the session changed mid-fetch, and autoscroll no longer fights the scroll-up anchor.
- **Run/session dropdown height**: session and run dropdowns are capped in height so the controls below them stay reachable.

## [1.13.0] - 2026-05-23

### Added

- **Server-driven playground message annotations — `hierarchy`, `tags`, `display`**: `PlaygroundMessage` now carries three optional server-emitted fields that let the server fully control message presentation without any client-side derivation:
  - `hierarchy: MessageHierarchyItem[]` — ordered path (e.g. workflow > sub-workflow > iteration), rendered as a chevron-separated trail. Display-only — this is not a navigation breadcrumb.
  - `tags: MessageTag[]` — classification chips with a closed-enum `color` (`muted | primary | success | warning | error | info`) and `variant` (`subtle | solid | outline`). When the server emits tags, the client renders exactly those — no merge with client-side defaults.
  - `display: PlaygroundMessageDisplay` — layout hint (`bubble | log | notice | card`). When omitted, the client picks a default from the role.
  - Pure `resolveMessageDisplay(message, options)` helper is exported alongside the types so consumers can mirror the dispatch.
  - Full contract documented in `api/README.md`.

- **`m().playground.messageAnnotations.hierarchyOf({ path })` i18n function**: Names a message's hierarchy trail by the path itself (e.g. `"From: ForEach Loop / Greeter"`). Hosts overriding `messages` should provide a localised function that accepts the joined path string. The tag strip has no aria-label — each chip self-labels and a generic group label was noise.

- **`awaiting_input` added to `PlaygroundSessionStatus` OpenAPI enum**: The TypeScript type already accepted this value; the schema is now in sync.

- **Dependent autocomplete fields via `autocomplete.params`**: `AutocompleteConfig` gains an optional `params` map (`{ paramName: fieldName }`) that wires sibling form values into the suggestion-fetch URL as query parameters. `FormAutocomplete` reactively clears the selected value and invalidates the suggestion cache when any dependency changes, guarded against firing on initial mount so restored config values are preserved. Added to the OpenAPI YAML schema and regenerated JSON Schema.

- **`FORM_VALUES_KEY` context key and `FormValuesGetter` type**: Both are now exported from `@flowdrop/flowdrop/form`. Custom field components registered via `fieldComponentRegistry` can call `getContext(FORM_VALUES_KEY)` to receive a `() => Record<string, unknown>` getter that always returns the current values of all sibling fields in the form. The context is set by both `ConfigForm` and `SchemaForm`. This is the stable public API for building cross-field interactions such as dependent autocomplete fields.

- **`schema` prop on registered autocomplete components**: Custom components registered to handle `format: "autocomplete"` fields (via `fieldComponentRegistry`) now receive the full `FieldSchema` object as a `schema` prop. This gives access to any custom property on the schema definition — for example a `dependencies` map — without FlowDrop needing to anticipate and forward each one individually.

- **`FormAutocomplete` exposed via `@flowdrop/flowdrop/form/autocomplete` subpath**: Consumers can now import and wrap `FormAutocomplete` directly to build custom autocomplete UIs without reimplementing type-ahead, debounce, and abort logic. `FormField` and `FormFieldLight` also consult `fieldComponentRegistry` for autocomplete fields, rendering registered overrides with the full prop set (including `node`, `edges`, and the resolved `autocomplete` config) before falling through to the built-in component.

- **Mobile responsiveness for the playground**: At ≤768 px viewports, `PlaygroundStudio` switches from side-by-side panes to one-at-a-time fullscreen. The pipeline panel takes the full viewport when open and exposes a "Back to chat" affordance; the drag resizer is hidden. Message bubbles, log rows, system notices, cards, and interrupt footers now flex-wrap and tighten padding at small widths; hierarchy labels truncate to 5 rem and log timestamps hide to recover horizontal space.

- **Container-query log layout**: `.message-stream` is now a CSS container (`container-name: fd-message-stream`). When the stream is ≤480 px wide, log rows stack onto three lines — meta/hierarchy on row 1, message body on row 2, tags on row 3 (indented to align with the body); timestamps hide. Triggered by container size, not viewport, so it fires correctly in narrow embedded mounts regardless of window size. A medium 2-row variant is also available.

- **Accessibility pass on the message stream**: Message bubbles and cards are `<article>` with role-named aria-labels; log rows carry `role="listitem"` + level/source aria-labels; system notices use `role="status"`. Tag groups are `role="group" aria-label="tags"`, individual chips include any `tag.type` in their aria-label, hierarchy trails wrap their `<ol>` in `<nav aria-label="message hierarchy">` and mark the last crumb with `aria-current`. Timestamps are `<time datetime=…>` with natural-language aria-labels. All decorative Iconify icons are `aria-hidden`. `prefers-reduced-motion` is respected on bubble/card fade-in and `InterruptBubble`'s slide-in.

### Fixed

- **Auth headers on `fetchCategories` and `fetchPortConfig`** (#27): Both functions hardcoded only `Content-Type` and ignored both the legacy `endpointConfig.auth` and the `AuthProvider` path. They now accept an optional `AuthProvider`, merge its headers on top of `getEndpointHeaders`, and `mountWorkflowEditor` exposes the same option.

- **`FormAutocomplete` correctness pass**: Four issues fixed —
  - Dependency-change guard replaced with value-comparison (`prevDepFingerprint`) so it works reliably on deferred and SSR mounts.
  - `AbortController` timeout race: the 5 s timeout closure now captures the controller in a local const and `clearTimeout` runs in `finally`, so the right request is always aborted regardless of exit path.
  - Suggestions cleared on blur when `params` is configured, so `fetchOnFocus` always re-fetches with current dependency values instead of showing stale results.
  - Warns via logger when `params` is non-empty but the `flowdrop:getFormValues` context is absent (silent failure in standalone usage).

- **Compact log rows in narrow panes**: Log rows no longer crammed together in narrow chat panes / embedded mounts — driven by the new container-query layout above.

### Changed

- **`MessageBubble` internals split into per-layout components**: `MessageBubble.svelte` is now a thin dispatcher (~50 lines) over `ChatBubble`, `LogRow`, `MessageNotice`, and `MessageCard`. Shared primitives `HierarchyTrail`, `MessageTagStrip`, and `MessageMarkdown` deduplicate the markup. `MessageTagChip` is driven by CSS custom properties. Public props on `MessageBubble` are unchanged, so this is internal-only.

## [1.12.0] - 2026-05-16

### Added

- **Kanban pipeline view**: A new `kanban` view in `PipelinePanel` renders a board where columns are driven by the server's `kanban_config` field on the pipeline response. Each column maps one or more execution statuses via `KanbanColumnDef.statuses`, so the board layout is entirely server-configurable without a client-side code change.
- **`KanbanColumnDef` and `KanbanConfig` types**: New exported types that model a server-defined kanban column (`key`, `label`, `statuses[]`, optional `color`) and the top-level `kanban_config` object (`columns[]`) returned by the pipeline API.
- **`paused` and `interrupted` execution statuses**: `NodeExecutionStatus` and `ExecutionStatus` now include `'paused'` (orange) and `'interrupted'` (cyan). Both statuses have dedicated icons, color tokens, and labels across the table, graph, and kanban views.
- **`status_summary` extensions**: `JobStatusSummary` gains `skipped`, `paused`, and `interrupted` count fields, mirroring the API schema update.
- **Pipeline table accordion rows**: Clicking a row in the pipeline table expands an inline accordion panel showing per-node execution details (start/end times, status, output). A second click collapses it.
- **`PipelineViewDef` extensibility**: `mountPlaygroundStudio()` now accepts a `pipelineViews` option and `PlaygroundStudio` accepts an `extraPipelineViews` prop. Each entry defines a `key`, `icon`, `label`, and a Svelte component that receives `PipelineViewProps`. The view key is persisted in `localStorage` and validated against built-ins + injected views on restore. `PipelineViewDef` and `PipelineViewProps` are exported from `@flowdrop/flowdrop/playground`.
- **New playground sub-components exported**: `MessageStream`, `ChatInput`, `ExecutionConsole`, and `ControlPanel` are now exported from `@flowdrop/flowdrop/playground` for hosts that need to compose custom playground layouts.
- **`getShowLogs()` store helper**: Exposed from `@flowdrop/flowdrop/playground` to read the playground log-panel visibility state.
- **Locked workflow graph in playground**: When no pipeline execution is running the playground now renders the workflow graph in read-only mode instead of a blank panel, giving users a visual reference of the workflow structure at all times.
- **Create session button**: When a playground has no sessions at all a prominent "Create session" button is shown directly in the empty state instead of an uninformative blank screen.
- **Full status coverage in table and graph views**: The pipeline table and execution graph now render distinct icons and color badges for every `NodeExecutionStatus` value, including the new `paused` and `interrupted` states.

### Fixed

- **Polling survives interrupts and terminal statuses**: The playground polling loop was silently cancelled when a pipeline reached a terminal status or transitioned through `awaiting_input`. Polling now resumes correctly after an interrupt is resolved and continues until the session is genuinely idle.
- **Unreported nodes no longer default to `pending`**: Nodes not mentioned in a pipeline response were being shown as `pending`. They are now left in their previous state (typically `idle`) until the server explicitly reports them.
- **Panel size re-clamp on container resize**: Draggable panel widths were not re-clamped when the viewport resized, causing the pipeline panel to overflow or jump. A `ResizeObserver` now re-applies the min/max constraints whenever the container dimensions change.
- **Node type label shows `metadata.id`**: The pipeline table was displaying the internal `universalNode` discriminator instead of the human-readable `metadata.id` value as the node type.
- **Node interaction disabled when workflow is locked or read-only**: Clicking or dragging nodes in the editor graph is now prevented when the workflow is in a locked or read-only state.
- **`showLogs` prop syncs reactively**: The log panel visibility was reading a stale prop value; it is now driven by a `$effect` that tracks the prop correctly.
- **Keyboard accessibility — interrupt prompts**: HITL interrupt dialogs can now be dismissed and confirmed with the keyboard.
- **Keyboard accessibility — session and pipeline chip dropdowns**: Both dropdowns are now fully navigable via keyboard (Arrow keys, Enter, Escape).
- **Port handles removed from keyboard tab order**: Port handles on workflow nodes are no longer reachable via Tab, reducing noise for keyboard-only users navigating the editor.
- **Keyboard-controlled horizontal resizer**: The `PlaygroundStudio` split-pane resizer responds to `ArrowLeft` / `ArrowRight` keys (10 px increments) in addition to mouse drag.

### Changed

- **Playground `i18n` — all UI strings are now message-keyed**: Every hardcoded string in the playground (button labels, status text, empty-state messages) has been extracted into the FlowDrop message map. Hosts that supply a custom `messages` object can now translate or override playground copy.
- **Playground internals refactored into `PlaygroundStudio`**: The demo `+page.svelte` and the `Playground` component have been restructured around the `PlaygroundStudio` 3-pane layout. This is an internal change with no public API impact.

## [1.11.0] - 2026-05-11

### Added

- **`PlaygroundApp` component**: A full-page playground wrapper that pairs the FlowDrop `Navbar` with `PlaygroundStudio`. Callers build their own `primaryActions` array (no hardcoded back/edit URLs), so the component can be embedded in any host that wants the standard FlowDrop chrome around the playground. The Navbar settings modal is wired through (`showSettings`, `settingsCategories`, `showSettingsSyncButton`, `showSettingsResetButton`) so hosts can restrict which tabs appear or hide the gear entirely.
- **`mountPlaygroundApp()`**: Vanilla JS / framework-agnostic mount function for `PlaygroundApp`, alongside a matching `PlaygroundAppMountOptions` type. Mirrors `mountPlaygroundStudio` so non-Svelte hosts (e.g. Drupal) can embed the full chrome.
- **`settings` option on all playground mount functions**: `mountPlayground`, `mountPlaygroundStudio`, and `mountPlaygroundApp` now accept a deep-merged `PartialSettings` value, mirroring `mountFlowDropApp`. Theme is re-initialized on every mount, after validation, so failed calls do not mutate global theme state.
- **Shared `NavbarAction` type**: Extracted to `types/navbar.ts` as the single source of truth and re-exported from the package entry points.

### Fixed

- **Mount runtime validation for `mode: 'modal'`**: `mountPlaygroundStudio` and `mountPlaygroundApp` now reject `mode: 'modal'` at runtime with a clear error, so JS hosts (Drupal SDC, where TS narrowing does not apply) get a useful message instead of a silent miscast.
- **`Playground` standalone height**: Switched from `height: 100vh` to `height: 100%` so the chat input is not clipped when a host wraps `Playground` with a navbar.

### Changed

- **No implicit `height`/`width: '100%'` default on playground mounts**: The previous default did not resolve inside parents that only set `min-height` (e.g. Drupal admin chrome under `.fd-fullscreen-layout`), collapsing the playground to zero. Hosts that need an inline size must now pass one explicitly via the `height` / `width` options; hosts that already size the container via CSS no longer have it overwritten. If you previously relied on the implicit cascade, pass `height: '100vh'` (or your desired value) when calling `mountPlayground` / `mountPlaygroundStudio` / `mountPlaygroundApp`.

## [1.10.0] - 2026-05-10

### Added

- **`PlaygroundStudio` component**: A drop-in split-pane component that combines `PipelinePanel` and `Playground` side by side — the same layout as the demo app, available as a single import. Accepts a `minChatWidth` prop (CSS-var backed, default 760 px).
- **`mountPlaygroundStudio()`**: Vanilla JS / framework-agnostic mount function for the split-pane layout, alongside a matching `PlaygroundStudioMountOptions` type. Mirrors `mountPlayground` so host apps can embed the integrated experience without Svelte.
- **Missing pipeline exports from 1.9.0**: `PipelinePanel`, `ExecutionList`, `PlaygroundExecution`, `getActiveExecutionId`, `getPinnedExecutionId`, `getLatestExecutionId`, `getPipelinePanelOpen`, and `pipelinePanelActions` are now all exported from the `@flowdrop/flowdrop` and `@flowdrop/flowdrop/playground` entry points.
- **`source` field on playground messages**: `PlaygroundMessageMetadata` gains an optional `source?: string` property so the subsystem that produced a message (e.g. `'pipeline'`, `'job'`, `'cron'`) can be identified. Rendered as a small pill badge before the node label in log rows and before the text in compact system notices.
- **Refresh button and `flowdrop:refresh-status` DOM event**: A Refresh button in the playground header triggers an immediate fetch of the latest messages and resumes polling if it had stopped. Host applications can also dispatch `flowdrop:refresh-status` on the mount container to trigger the same action programmatically.
- **Sequence-number polling cursor**: Incremental message fetches now use `?since=<sequenceNumber>` instead of a timestamp, matching the `PlaygroundMessage.sequenceNumber` field in the OpenAPI spec. `getLastSequenceNumber()` is exposed from `playgroundService`; `getLatestSequenceNumber()` and `getLastPollSequenceNumber()` from `playgroundStore`. `startPolling` accepts an optional `initialSequenceNumber` seed to avoid a full re-fetch on restart.
- **Automatic pipeline panel refresh**: When following the latest run (not pinned to a historical execution), the pipeline panel re-fetches pipeline data from the server on every incoming message batch. Pinned historical runs are unaffected. The panel also auto-clears the pin when a new execution is detected in incoming messages, or when the user sends a new message.
- **`PlaygroundMessagesPagination` type**: Exported from both `@flowdrop/flowdrop/playground` and the core index.
- **`getCanSendMessage()`**: New store helper that combines `isExecuting`, `awaitingInput`, and no-active-session guards into a single predicate for the send button and `handleSend`.

### Fixed

- **Automatic pagination of `getMessages`**: `playgroundService.getMessages` now follows pagination automatically — it fetches pages of 100 until `pagination.has_more` is false, then returns all messages merged. Previously only the first page was returned when a session had many messages. Also corrects `PlaygroundMessagesApiResponse` to match the actual server shape where pagination is nested under `pagination: { has_more, total, limit, offset }` rather than a top-level `hasMore` field.
- **Pipeline run picker status icon after completion**: Execution entries were stuck at `'running'` indefinitely because `updateSessionStatus()` only promoted them to `'completed'` on `'completed'` or `'failed'` — but the server returns `'idle'` when a pipeline finishes normally. `'idle'` is now mapped to `'completed'` in the `PlaygroundExecution` entry.
- **Node statuses in pipeline panel after HITL resolution**: `WorkflowEditor` accepted a `nodeStatuses` prop but never applied it, so Confirmation and Chat Output nodes remained in their pre-interrupt visual state after an interrupt resolved (since `loadNodeExecutionInfo` only fires on `pipelineId` change). A new `$effect` watches `props.nodeStatuses` and maps values onto `flowNodes[*].data.executionInfo` directly from the data already fetched by `PipelineStatus.fetchPipelineData()`.
- **Execution ID detection from interrupt metadata**: The server no longer stamps `executionId` on user messages — it now arrives only as `metadata.execution_id` (snake_case) inside interrupt messages. `syncExecutionsFromMessages` falls back to that field so new runs are correctly detected and the pipeline panel switches to the right run.
- **`PlaygroundStudio` refresh trigger**: `PlaygroundStudio` was passing `refreshTrigger={getMessages().length}` (a stale approach) instead of `getPipelineRefreshTrigger()`, which applies the pinned-vs-latest guard. Aligned with the fix already in `+page.svelte`.
- **`isExecuting` / `isPolling` desync**: `isExecuting()` was reading `playgroundService.isPolling()`, which returns `true` whenever a polling loop is active — including during `awaiting_input` when `_isExecuting` is `false`. It now reads `getIsExecuting()` from the store, which is derived from `_currentSession.status === 'running'`, so the two cannot desync. The stop button and send button guards are updated accordingly.
- **State machine edge cases**: `loadSession` seeds the polling timestamp and uses `applyServerResponse`; `handleSelectSession` resets status to `idle` before loading the next session; `handleSendMessage` guards with `getIsExecuting()` and resets to `idle` on error; `handleStopExecution` resets status in the catch block; `handleInterruptResolved` restarts polling and sets executing if the server resumed. A `visibilitychange` listener triggers an immediate catch-up fetch when the user returns to the tab.
- **Concurrent session loads**: `loadedInitialSessionId` is assigned before the first `await` in `loadInitialSession`, making the `$effect` guard visible synchronously and preventing a second concurrent load when reactive dependencies change mid-load.
- **Intra-batch message duplicates**: `addMessages` now deduplicates against the incoming batch itself (not only existing messages), preventing `each_key_duplicate` errors when the server returns the same message ID twice in one response.
- **Scroll to bottom on new messages**: Scroll anchor now fires reliably when new messages arrive, fixing cases where the message list did not scroll to the latest entry.
- **Log row icon alignment**: Icons in playground log rows are now vertically centered.

### Changed

- **Pipeline selector shows execution ID, not "Run #N"**: The pipeline chip and run picker popover now display the raw execution ID in a monospace truncated format. The `runLabel` prop is removed from `PipelineStatus`; it receives `pipelineId` directly as its label. `PlaygroundStudio` and the page component no longer need to compute a run label.
- **Pipeline refresh trigger moved into the store**: `applyServerResponse` now owns the `_pipelineRefreshTrigger` counter and increments it whenever a message batch arrives while following latest. Consumer pages call `getPipelineRefreshTrigger()` and pass it to `PipelinePanel`.

## [1.9.0] - 2026-05-09

### Added

- **Integrated pipeline view in the playground**: A toggleable side panel displays a live embedded pipeline canvas alongside the chat. The panel can be shown or hidden via a pipeline toggle in the session header, without leaving the playground.
- **Resizable pipeline panel**: Users can drag the separator between the pipeline panel and the chat panel to adjust the split to their preference.
- **Run picker and "latest" toggle in the pipeline panel header**: Select a specific run to inspect directly from the panel, or pin to the latest run automatically.
- **Session chip dropdown in standalone playground**: Replaces the previous sidebar with a compact chip that opens a dropdown for switching sessions, reducing visual clutter.
- **Global skin token propagation**: Skin design tokens are now applied from the top-level app layout so all embedded views inherit the correct theme.

### Fixed

- **Pipeline panel canvas height**: The embedded canvas now fills the panel correctly instead of expanding to `100vh`, which previously caused the panel to overflow the viewport.
- **Pipeline toggle icon**: Corrected to `mdi:source-branch` to match the icon used in the Pipelines navigation item.

### Changed

- **Session routing**: Playground sessions now navigate via dedicated URL segments for cleaner, bookmarkable URLs.
- **Pipeline and Logs toggles moved to session header**: Both controls now live beside the session title rather than being split across the navbar and chat panel.
- **Edit workflow link moved to navbar**: Relocated from the chat header for more consistent top-level navigation.
- **Playground layout**: Pipeline panel is now in the middle column; chat panel is on the right.
- **Log display**: Log entries replaced with compact terminal-style rows for denser, more readable output.
- **Chat bubble design**: Modernized visual treatment with updated typography and spacing.
- **Pipeline run chip label**: The current run label is always visible in the pipeline chip regardless of pin state.
- **Design tokens**: Hardcoded colour and sizing values in the playground replaced with `--fd-*` design tokens. Pipeline panel and embedded canvas use `--fd-muted` background.

## [1.8.1] - 2026-04-28

### Fixed

- **AI Assistant freeze on corrupted batches with unclosed `"""`**: When a low-quality LLM emitted a multiline `set` value that opened `"""` without a matching closing `"""` on its own line, `extractCommands` silently swallowed everything from the opener through end-of-input. Surviving commands referenced nodes whose `add` had been eaten, failing with `NODE_NOT_FOUND` and triggering up to three auto-retry round-trips that locked the chat input behind `isLoading`. The dangling buffer is now flushed as a (broken) command at end-of-input, the parser flags it with a clear `Unclosed """ block` error, and `handleApproveCommands` skips the auto-retry cascade when the batch already contained a parse error.

## [1.8.0] - 2026-04-28

### Added

- **`clearAllDrafts()` API**: New method on the mounted `MountedFlowDropApp` instance and as a standalone export from `@flowdrop/flowdrop/editor`. Removes every `localStorage` key beginning with `flowdrop:draft:` (plus the configured `draftStorageKey`, when called via the instance). Intended for host applications to call from their logout handler so workflow drafts do not persist across user sessions on shared browser profiles.
- **Typed, overridable messages system (i18n)**: Every user-facing label, tooltip, placeholder, and notice in the library is now rendered from a single typed `Messages` tree. Pass `messages` to `<FlowDrop>` (a `DeepPartial<Messages>` value or a callback returning one) to override any subset; missing keys fall through to the English defaults. Reactive overrides (paraglide-js, sveltekit-i18n, or any reactive store) propagate locale changes into FlowDrop without a subscription. New public exports from `@flowdrop/flowdrop`: `defaultMessages`, `mergeMessages`, `setMessages`, `getMessages`, `m`, plus the `Messages` and `MessagesOverride` types. Components used outside the `<FlowDrop>` provider fall back silently to English.

### Changed

- **"AI Chat" renamed to "AI Assistant"**: The bottom-panel tab label, panel notice, settings entry ("AI Assistant Auto-retry"), and aria-label now read "AI Assistant" to better reflect the panel's role as a workflow-building assistant rather than a generic chat. Internal component names, CSS classes, and the underlying `chat` settings/storage keys are unchanged, so no host-side migration is required.

### Deprecated

- **Per-component label props in favour of `messages`**: `SchemaForm`'s `saveLabel` / `cancelLabel`, `FormToggle`'s `onLabel` / `offLabel`, `FormArray`'s `addLabel`, and `AIChatPanel`'s `placeholder` keep working but emit a one-shot dev-mode `console.warn`. They will be removed in v2.0. Replace each with the corresponding key under `messages` (see the i18n guide for the mapping table). Workflow-level overrides on interrupt configs (`config.confirmLabel`, `config.acceptAllLabel`, etc.) are **not** deprecated — those are runtime data from the workflow author, not component-prop API.

### Fixed

- **Minimap visually distinct from canvas**: The MiniMap defaulted to `--fd-card`, which is identical to `--fd-background` in light mode, causing users to click and drag on it mistaking it for the canvas. The minimap background now uses `--fd-muted`, node fill uses `--fd-muted-foreground` for contrast in both light and dark modes, and the panel renders with a border, rounded corners, and a shadow so it reads as a floating overlay.
- **Markdown editor strings reconfigure on locale change**: `FormMarkdownEditor`'s placeholder and content `aria-label` live inside CodeMirror, which sits outside Svelte's reactivity graph. They now reconfigure via dedicated `Compartment`s when the consumer's locale changes, so translated copy reaches the editor without a remount.

### Performance

- **Identity-preserving message merge**: `mergeMessages` now lazy-allocates — when override leaves are `===` to the corresponding base values (the common case for paraglide-style overrides where `p.save()` returns the same `'Save'` string each call thanks to JS string interning), the base reference is returned unchanged at every level it applies. Stops downstream `$derived(m().branch)` reads in components from invalidating on every parent re-render when the consumer passes an inline `messages={{...}}` literal whose contents are stable but whose outer identity churns.
- **Hoisted `m()` branch reads**: Components that read the same `m().branch.*` repeatedly per render now pull the branch into a single `$derived` at the top of the script — one getter walk per render instead of N×M. Covers Navbar, NodeStatusOverlay, FormArray, all interrupt prompts, AIChatPanel, CommandPreview, ChatPanel, SessionManager, NotesNode, and the per-port `aria-label`s inside `WorkflowNode` / `GatewayNode` `{#each}` loops, plus FormAutocomplete and FormPrompt.

### Documentation

- **Logout integration recipe**: `auto-save-and-drafts.md` now documents that drafts persist in `localStorage` until explicitly cleared and shows the recommended `clearAllDrafts()` integration pattern.
- **i18n & Custom Messages guide**: New `apps/docs` page covering the `messages` prop, the `Messages` shape by domain, the paraglide-js wiring recipe, and the migration table from deprecated label props.

## [1.7.0] - 2026-04-10

### Added

- **`workflowSettingsSchema` prop**: Pass a `ConfigSchema` to the `App` component to inject additional fields into the Workflow Settings panel. Values are persisted in a new `workflow.config` field and round-trip correctly through load/save.

### Fixed

- **CodeEditor JSON string preservation**: External value updates to a `CodeEditor` field no longer strip quotes from JSON string values.
- **`workflowSettingsSchema` reserved name collision**: Consumer-supplied schema properties that shadowed built-in workflow fields (`name`, `description`, `format`) would silently overwrite the schema definition and produce a broken settings panel. Colliding keys are now filtered out and a warning is logged.
- **Port preservation on mount**: `App` no longer reinitialises the port compatibility checker when one has already been set, preserving custom port configs in SvelteKit route usage.
- **SimpleNode description fallback removed**: Nodes without a description no longer render a placeholder `"A configurable simple node"` paragraph.

### Refactored

- **Port compatibility init check**: Replaced try/catch-as-sentinel pattern with an explicit `isPortCompatibilityInitialized()` predicate, making the intent clear and reserving exceptions for genuinely unexpected conditions.

## [1.6.0] - 2026-04-08

### Added

- **Progressive command execution**: AI chat apply flow executes each command with a 100 ms inter-command delay so canvas updates are visually distinct. `executeBatch` is now async with an optional `delayBetweenMs` option; undo still covers the entire batch as a single transaction.
- **Command preview feedback states**: After clicking Apply, preview buttons are replaced with "Applying…" (spinning) then "Applied" (green). After Cancel, replaced with "Dismissed" (muted). The preview block stays mounted in both cases so chat history shows what was actioned.
- **AI response markdown rendering**: Assistant messages in the AI Chat panel are rendered as sanitised markdown instead of plain text.
- **Auto-retry on batch command failure**: When AI-generated commands fail, the panel automatically sends a structured error report back to the LLM (up to 3 attempts) so it can self-correct. Retry notices render as muted "Auto-retrying (attempt N/3)…" spinners, keeping raw error context out of the visible conversation. Controlled by a new `chatAutoRetry` setting in `BehaviorSettings` (default: `true`).

### Fixed

- **Triple-quote multiline parsing**: `chatResponseParser` and the commands parser now correctly handle triple-quoted (`"""`) multi-line strings in DSL blocks, preventing premature block truncation.

## [1.5.0] - 2026-04-03

### Added

- **Node swap**: Users can replace a node with a different node type while preserving connections and configuration. A three-pass port matching algorithm maps ports by name, type, and direction, carrying over compatible config values automatically.
- **Swap UI components**: New `NodeSwapPicker`, `SwapMappingEditor`, and `SwapConfirmBar` components with full skin-aware theming support for both default and minimal themes.
- **Swap store integration**: `workflowStore.swapNode()` action with `onBeforeSwap` and `onAfterSwap` event hooks, plus JSON schema support for swap configuration validation.
- **Interrupt prompt previews**: Human-in-the-Loop documentation now includes live interrupt prompt previews.
- **Command console**: A DSL-driven command console lets users control the canvas via typed commands — add/delete nodes, connect ports, rename, get/set config, undo/redo, select, move, swap, and auto-layout. Toggle with a toolbar button or keyboard shortcut.
- **Command autocomplete**: Context-aware autocomplete suggests command verbs, node type IDs, live node IDs, port names, and config keys as the user types.
- **Command history**: Up/Down arrow keys navigate previously executed commands within the session.
- **Multi-line paste execution**: Pasting multiple lines into the console executes each line as a separate command in sequence.
- **Rich console output**: Command results are formatted with colour-coded status, structured tables for `list`, and inline node/port detail for `info`.
- **Canvas commands**: `canvas fitview`, `canvas zoom <level>`, `canvas pan <x> <y>`, and `canvas reset` control the viewport from the command line.
- **Layout command**: `layout beautify` normalises node spacing across the canvas using dimension-aware auto-layout with increased horizontal distance (120 px).
- **AI Chat panel**: A bottom-panel chat UI sends natural-language prompts to a configurable backend chat endpoint. The assistant's response is parsed for embedded FlowDrop DSL command blocks, which are previewed and can be applied to the canvas in one click.
- **CommandPreview component**: Displays extracted DSL commands from an AI response with accept/cancel controls before they are executed.
- **Bottom panel tab system**: Extensible tab bar at the bottom of the canvas hosts the AI Chat panel and future panels.
- **Chat API service**: Typed `chatService` wraps the chat endpoint; `chatResponseParser` and `commandClassifier` are independently unit-tested.
- **MSW mock handlers**: Development and test mock handlers for the chat API endpoints ship with the library.
- **OpenAPI spec for chat endpoints**: `libs/flowdrop/api/v1/paths/chat.yaml` documents the chat request/response contract.
- **`COMMAND_HELP` export**: Machine-readable command help is exported for use by backend LLM prompts.
- **DSL prompts**: `dsl-system-prompt.md` and `dsl-llm-prompt.md` ship as reference material for integrating the FlowDrop DSL with LLM backends.

### Fixed

- **Reactive derivations**: Replaced `$derived(() => { ... })` block-style pattern with `$derived.by(() => { ... })` across components, fixing Svelte 5 reactivity warnings.
- **Sidebar search**: Eliminated duplicate filter pass in node sidebar search; now uses a plain `Set` for deduplication.
- **Cycle detection**: Cycle detection in the graph editor is cached as a `$derived` with an FSM guard, preventing redundant recomputation on unrelated state changes.

### Performance

- **Version counter dirty detection**: Replaced JSON snapshot comparison in workflow stores with an integer version counter, eliminating per-keystroke serialisation overhead.
- **`structuredClone` for history snapshots**: History snapshots now use `structuredClone` instead of `JSON.parse(JSON.stringify(...))`, cutting snapshot time roughly in half.
- **Proximity type cache**: Compatible-types lookup in the proximity connection helper is cached per `dataType` for the duration of a drag, avoiding repeated linear scans.
- **Insertion sort for playground messages**: Single-message additions to the playground message list use insertion sort rather than a full re-sort.
- **Pending interrupt count**: Pending interrupt count is derived with a counter loop rather than `.filter().length`, avoiding an intermediate array allocation.
- **Bezier path deduplication**: Redundant bezier path calculation on the edge renderer is eliminated; the result computed for rendering is reused for arrowhead positioning.
- **Edge style node lookup**: Edge style helper uses a `Map` lookup instead of `.find()` on every render, reducing per-edge cost from O(n) to O(1).
- **Port coordinate batch updates**: `portCoordinateStore` batches `SvelteMap` writes so subscribers receive a single notification per layout pass instead of one per port.

## [1.4.0] - 2026-03-16

### Added

- **Settings modal customization**: `mountFlowDropApp` now accepts `settingsTitle`, `settingsDescription`, and `settingsFields` options, allowing vanilla JS consumers to customize the settings modal without Svelte.
- **Themeable logo**: Logo colors are now driven by skin tokens (`--fd-logo-*`), adapting automatically to light/dark themes.
- **Themeable xyflow controls**: SvelteFlow Controls and MiniMap components now inherit colors from skin tokens instead of using hardcoded defaults.
- **Sidebar collapse**: Sidebar collapses fully to zero width with a floating canvas toggle button, freeing more canvas space.
- **Dynamic ports for all node types**: SimpleNode and SquareNode now support `config.dynamicInputs` and `config.dynamicOutputs`, allowing users to add custom input/output ports at runtime via the config form. Previously only WorkflowNode rendered dynamic ports.

### Fixed

- **Arrowhead alignment**: Edge arrowheads now use the exact bezier derivative at the endpoint for rotation, eliminating subtle misalignment on curved edges.
- **Navbar overflow**: Action buttons remain accessible on small screens; breadcrumbs compact to icon-only at narrow widths.
- **Storybook warnings**: Resolved `svelte-check` warnings in EdgeDecorator story and fixed incorrect `iconName` prop usage in CanvasBanner story.

### Changed

- **Sidebar header**: Removed redundant "Components" header from the node sidebar.
- **Navbar layout**: Responsive navbar now uses icon-only breadcrumbs and a compact logo on smaller viewports.

### Internal

- Converted codebase from tabs to 2-space indentation.
- Regenerated workflow JSON schema.
- Documented `SettingsPanel` and `SettingsModal` component props with vanilla JS usage examples.

## [1.3.0] - 2026-03-15

### Added

- **Port ordering**: `portOrder` field on `NodeUIExtensions` lets consumers define a custom display order for ports on WorkflowNode, SimpleNode, and SquareNode.
- **Manual port hiding**: `hiddenPorts` field on `NodeUIExtensions` allows specific ports to be explicitly hidden by ID, complementing the existing "hide unconnected ports" setting.
- **All-ports display**: SimpleNode and SquareNode now render all ports by default. The previous heuristic that limited display to at most one data port and one trigger port per side has been removed.
- **Shared port utilities**: `getPortTop` and `isPortVisible` extracted as pure, tested utilities in `portUtils.ts`, eliminating duplicated positioning and visibility logic across node components.

### Changed

- **SimpleNode**: Port rendering now uses `applyPortOrder` and iterates the full port list, matching the behavior already present in WorkflowNode and GatewayNode.
- **SquareNode**: Port rendering aligned with SimpleNode — all ports are visible by default, `portOrder` and `hiddenPorts` are respected, and node height is derived dynamically from the visible port count.

### Internal

- Replaced `$derived(() => fn())` getter anti-pattern with `$derived(fn())` across WorkflowNode, SimpleNode, and SquareNode.
- Added unit tests for `getPortTop` and `isPortVisible` (34 tests passing).

## [1.2.2] - 2026-03-13

### Fixed

- **Drag freeze**: Dragging a node caused the browser to freeze when proximity connect was enabled. A reactive `SvelteMap` was being iterated inside a Svelte 5 `$effect`, then mutated in the same call — creating an infinite reactive loop. Both `updateNodePortCoordinates` and `removeNodePortCoordinates` in the port coordinate store now wrap the read with `untrack()` to break the dependency.

## [1.2.1] - 2026-03-13

### Fixed

- **Icon theming**: Canvas banner icon color now uses `muted-foreground` so it adapts correctly in both light and dark themes instead of rendering as a fixed dark color.
- **Sidebar empty state**: Replaced emoji characters in the "No node types available" message with inline SVGs, fixing rendering inconsistencies across platforms. Loading spinner now correctly clears when the node types fetch returns an empty result (was already fixed for failed fetches in 1.2.0, this patch covers the empty-response path too).

## [1.2.0] - 2026-03-13

### Changed

- **`theme` in mount API**: `mountFlowDropApp` now accepts a `theme` field in `FlowDropMountOptions`, exposing the theme system introduced in 1.1.0 through the JS embed API. Callers can pass a named theme (`'default'` | `'minimal'`) or a custom `FlowDropTheme` object without relying on persisted user settings.

### Fixed

- **Empty canvas banner on mobile**: The "Drag components here" banner was hidden behind the sidebar on screens ≤ 768 px (where the sidebar overlays the canvas). The banner now offsets left by the sidebar width so it centers within the visible canvas area.
- **Persistent loading spinner**: The sidebar spinner continued spinning indefinitely when the node types fetch failed or returned an empty result. It now clears once the request completes, showing the "No node types available" message instead.

## [1.1.0] - 2026-03-12

### Added

- **Theme system**: New `theme` prop on `<App>` accepts a built-in theme name (`'default'` | `'minimal'`) or a custom `FlowDropTheme` object. Themes bundle a visual skin (CSS tokens) with behavioral UI config defaults.
- **Skin system**: New `FlowDropSkin` type with `tokens` (light/base) and `darkTokens` (dark mode overrides), enabling full light/dark palette control per theme. Built-in skins: `'default'` and `'slate'`.
- **Built-in themes**: `'default'` (preserves original behavior) and `'minimal'` (dark slate palette with flat sidebar layout, matching the flowdrop.io demo).
- **CSS display tokens**: New `--fd-*` tokens to toggle UI variants without custom CSS — `sidebar-header-display`, `sidebar-search-display`, `sidebar-card-display`, `sidebar-flat-display`, `node-icon-display`, `node-circle-display`.
- **Flat sidebar layout**: Sidebar can now render nodes as a compact dot+name list (controlled via `--fd-sidebar-flat-display` / `--fd-sidebar-card-display` tokens).
- **`UISettings.theme` field**: Persisted user preference for the active theme (`'default'` | `'minimal'`). Existing settings without this field default to `'default'`.
- **`NodeSidebar.categoriesDefaultOpen` prop**: Controls whether category accordions start expanded in card mode.
- **New exported types**: `FlowDropTheme`, `FlowDropThemeName`, `FlowDropSkin`, `FlowDropSkinTokens`, `FlowDropSkinName`.

### Changed

- **Navbar action rendering**: `primaryActions` are now rendered exclusively through a split-button/dropdown. Previously the first action was rendered as a separate standalone button — consumers who relied on that distinct visual treatment will see a layout change.
- **Sidebar default layout**: The minimal/slate theme uses a flat list layout instead of the accordion card layout. The default theme is unchanged.

### Internal

- Removed JavaScript-based skin logic from `NodeSidebar` in favour of CSS token control.
- Theme resolution handles named base + inline token merging (e.g. `{ name: 'minimal', skin: { tokens: { primary: '#e11d48' } } }`).

## [1.0.1] - 2026-03-11

### Fixed

- **Edge rendering**: Shortened edge paths to terminate at the arrow base instead of the tip, preventing visual overshoot at connection points
- **Duplicate workflow saves**: Fixed a bug where backends using UUIDs as primary keys would always receive `POST` instead of `PUT` on save, causing duplicate workflows to be created on every save. The fix detects existing workflows by the presence of an `id` field rather than matching a UUID regex pattern ([#26](https://github.com/flowdrop-io/flowdrop/issues/26))

### Internal

- Added unit tests for `globalSaveWorkflow` covering both legacy and enhanced client paths
- Added E2E regression test for the UUID-based workflow save behavior

## [1.0.0] - 2026-03-11

First stable release of `@flowdrop/flowdrop`. This marks the library as production-ready after extensive development during the 0.0.x series under the `@d34dman/flowdrop` namespace. See [previous changelog](CHANGELOG-pre-1.0.0.md) entries for detailed history of features, fixes, and breaking changes.
