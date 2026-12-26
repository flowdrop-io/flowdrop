/**
 * Node layout: the model every layout primitive works on.
 *
 * A plain picture of the canvas — card boxes, where each handle sits on its
 * card, and the wires between them — so the geometry, the score and the
 * primitives stay pure (no Svelte, no DOM, no xyflow). `fromWorkflow` builds it
 * from a workflow; the commands write the result back.
 *
 * @module layout/types
 */

/** The canvas grid every position is on. */
export const LAYOUT_GRID = 20;
/** Default gap between cards side by side (decision D2; an editor setting). */
export const DEFAULT_LAYOUT_GAP_X = 120;
/** Default gap between stacked cards (decision D2; an editor setting). */
export const DEFAULT_LAYOUT_GAP_Y = 40;
/**
 * The most cards the graph sweep (`layout beautify`, Tidy up) takes on. It runs synchronously and
 * its cost grows faster than the card count (about 1 s at 100 cards, 10 to 16 s at 200), so a
 * bigger graph is refused with a clear message instead of freezing the editor.
 */
export const MAX_SWEEP_CARDS = 120;
/** How far cards stay from a drawn bus: less than from each other, a bus is a line. */
export const BUS_CLEARANCE = 60;
/** A return lane runs this far under the lowest card of its loop body. */
export const LANE_CLEARANCE = 40;
/** Distance between stacked return-lane tracks. */
export const LANE_TRACK_PITCH = 20;

/**
 * `card` is laid out. `note` and `caption` are annotations: never moved, never
 * in a node order, and cards keep clear of them (decision D8).
 */
export type LayoutCardKind = 'card' | 'note' | 'caption';

/** A handle centre, from its card's top-left corner. */
export interface LayoutHandle {
  portId: string;
  dx: number;
  dy: number;
  /**
   * A handle the `ports` primitive may not move: a reserved port, a header pin,
   * a gateway branch (decision D4).
   */
  fixed?: boolean;
}

export interface LayoutCard {
  id: string;
  kind: LayoutCardKind;
  /** Top-left, flow units. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Input handles in display order (top to bottom). */
  inputs: LayoutHandle[];
  /** Output handles in display order (top to bottom). */
  outputs: LayoutHandle[];
  /**
   * Room the card's interface tags take beside it: `left` of its inputs, `right` of its
   * outputs. Spacing, overlaps and columns count it as part of the card.
   */
  tags?: { left: number; right: number };
  /** Something that needs less air beside it than a card (a piece of a drawn bus). */
  clearance?: number;
}

/** The x range a card takes on the canvas, its interface tags included. */
export function cardSpanX(card: LayoutCard): [left: number, right: number] {
  return [card.x - (card.tags?.left ?? 0), card.x + card.width + (card.tags?.right ?? 0)];
}

export interface LayoutWire {
  id: string;
  source: string;
  sourcePort: string;
  target: string;
  targetPort: string;
  /** Targets a `loop_back` port: not counted as straight or backward. */
  loopback: boolean;
  /**
   * Runs through a drawn bus, so nobody sees it go from card to card. It still says which card
   * comes first, but it has no path to straighten or cross.
   */
  onBus?: boolean;
}

export interface LayoutGraph {
  cards: LayoutCard[];
  wires: LayoutWire[];
  /**
   * The pieces of the drawn buses, each a box without width or height. Cards move off them; absent
   * without a bus.
   */
  bus?: Array<{ x: number; y: number; width: number; height: number }>;
}

/**
 * The work a layout may still do, counted and never timed, so a workflow gets the same layout on
 * every machine. A candidate move counts the cards it is checked against, and the wires once its
 * paths are looked at; with return lanes also the square of their number, which is what working
 * them out anew costs.
 */
export interface LayoutBudget {
  left: number;
}

/**
 * What `tidyGraph` may do over all groups of a canvas, about a second. Every card still goes into
 * its column and off the others after it is spent, and the rounds go on while something is too
 * close: that much is done whatever it costs.
 */
export const TIDY_BUDGET = 3_000_000;
/** What `arrangeGraph` may spend on bettering its first arrangement, over all groups. */
export const ARRANGE_BUDGET = 1_200_000;

/** Whether the budget of a layout is used up. Without a budget there is no end. */
export const spent = ({ budget }: LayoutOptions): boolean => !!budget && budget.left <= 0;

export interface LayoutOptions {
  /** Filled in by `tidyGraph` and `arrangeGraph`; a caller may bring its own. */
  budget?: LayoutBudget;
  /** Gap between cards side by side. */
  gapX: number;
  /** Gap between stacked cards. */
  gapY: number;
  /** How a loopback is drawn: a return lane under the loop body (decision D5, the default), or the bezier (tests). */
  loopbacks: 'curve' | 'lane';
  /**
   * Where column 0 starts. `start` (default): at the leftmost start node, so a single `column`
   * move lines a node up with what feeds it. `left`: at the leftmost card, which the sweep uses
   * because it lays out every card and translates the graph back afterwards.
   */
  columnOrigin?: 'start' | 'left';
}

export const DEFAULT_LAYOUT_OPTIONS: LayoutOptions = {
  gapX: DEFAULT_LAYOUT_GAP_X,
  gapY: DEFAULT_LAYOUT_GAP_Y,
  loopbacks: 'lane'
};
