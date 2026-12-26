/**
 * The drawn lanes on the canvas (`?workflow=swimlanes`): where things are, and
 * what is saved.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { save } from './bus-helpers';

export type Point = { x: number; y: number };

export interface SavedLanes {
  nodes: Array<{ id: string; position: Point }>;
  edges: Array<{ sourceHandle: string; targetHandle: string }>;
  metadata: {
    swimlanes?: Record<
      string,
      {
        label: string;
        at: [number, number];
        length: number;
        lanes: Array<{ id: string; label: string; size: number; nodes: string[] }>;
      }
    >;
  };
}

export const card = (page: Page, id: string) => page.locator(`.svelte-flow__node[data-id="${id}"]`);
export const sets = (page: Page) => page.getByTestId('swimlanes');
/** The lanes of one set, top to bottom. */
export const lanes = (page: Page, setId = 'order') =>
  page.locator(`[data-set="${setId}"]`).getByTestId('swimlane');

export async function box(locator: Locator) {
  const found = await locator.boundingBox();
  expect(found).not.toBeNull();
  return found!;
}

/** The two sets of the test workflow, settled after the load. */
export async function openLanes(page: Page, query = ''): Promise<void> {
  await page.goto(`/test/editor?workflow=swimlanes${query}`);
  await expect(card(page, 'take.1')).toBeVisible();
  await expect(sets(page)).toHaveCount(2);
  // The cards are on their lanes once they are measured.
  await expect(page.getByRole('group', { name: 'Finance and accounting, 1 step' })).toBeAttached();
  await still(page);
}

/** Wait for the view to stop moving after the first fit. */
export async function still(page: Page): Promise<void> {
  const view = page.locator('.svelte-flow__viewport');
  let last = '';
  await expect(async () => {
    const now = (await view.getAttribute('style')) ?? '';
    const same = now === last;
    last = now;
    expect(same).toBe(true);
  }).toPass({ intervals: [150] });
}

/** Where a flow point is on screen. */
export async function onScreen(page: Page, x: number, y: number): Promise<Point> {
  return page.locator('.svelte-flow__viewport').evaluate(
    (view: HTMLElement, at) => {
      const matrix = new DOMMatrix(getComputedStyle(view).transform);
      const parent = view.parentElement!.getBoundingClientRect();
      const point = matrix.transformPoint(new DOMPoint(at.x, at.y));
      return { x: parent.x + point.x, y: parent.y + point.y };
    },
    { x, y }
  );
}

export async function zoomOf(page: Page): Promise<number> {
  return page
    .locator('.svelte-flow__viewport')
    .evaluate((view) => new DOMMatrix(getComputedStyle(view).transform).a);
}

/** Press on a spot and move by flow units; the caller lets go. */
export async function grab(page: Page, from: Point, dx: number, dy: number): Promise<void> {
  const zoom = await zoomOf(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx * zoom, from.y + dy * zoom, { steps: 12 });
}

/** The spot to take a card by: the middle of its top edge, clear of its ports. */
export async function cardGrip(page: Page, id: string): Promise<Point> {
  const found = await box(card(page, id));
  return { x: found.x + found.width / 2, y: found.y + 12 };
}

export async function saved(page: Page): Promise<SavedLanes> {
  return (await save(page)) as unknown as SavedLanes;
}

/** The nodes each lane lists, per set, by lane id. */
export function listed(document: SavedLanes, setId = 'order'): Record<string, string[]> {
  const set = document.metadata.swimlanes![setId];
  return Object.fromEntries(set.lanes.map((lane) => [lane.id, lane.nodes]));
}

export function position(document: SavedLanes, id: string): Point {
  return document.nodes.find((node) => node.id === id)!.position;
}

export const wires = (document: SavedLanes) =>
  document.edges.map((edge) => `${edge.sourceHandle} > ${edge.targetHandle}`).sort();

export const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** Select cards one by one. */
export async function pick(page: Page, ...ids: string[]): Promise<void> {
  // By what the browser says it is, as xyflow decides.
  const key = await page.evaluate(() => (navigator.userAgent.includes('Mac') ? 'Meta' : 'Control'));
  await card(page, ids[0]).click({ position: { x: 100, y: 12 } });
  await page.keyboard.down(key);
  // Dispatched, since Control and a real click are a right-click on a Mac.
  for (const id of ids.slice(1)) await card(page, id).dispatchEvent('click', { bubbles: true });
  await page.keyboard.up(key);
  await expect(page.locator('.svelte-flow__node.selected')).toHaveCount(ids.length);
}

/** Select cards with a box around them, which leaves xyflow's selection wrapper over them. */
export async function boxSelect(page: Page, ...ids: string[]): Promise<void> {
  const boxes = await Promise.all(ids.map((id) => box(card(page, id))));
  await page.keyboard.down('Shift');
  await page.mouse.move(
    Math.min(...boxes.map((b) => b.x)) - 12,
    Math.min(...boxes.map((b) => b.y)) - 12
  );
  await page.mouse.down();
  await page.mouse.move(
    Math.max(...boxes.map((b) => b.x + b.width)) + 12,
    Math.max(...boxes.map((b) => b.y + b.height)) + 12,
    { steps: 8 }
  );
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator('.svelte-flow__selection-wrapper')).toBeVisible();
}

export const title = (page: Page, set: string) =>
  page.getByRole('button', { name: `${set}, lanes`, exact: true });
export const laneName = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
export const nameInput = (page: Page) => page.getByTestId('swimlane-name-input');

export const centre = async (locator: Locator) => {
  const { x, y, width, height } = await box(locator);
  return { x: x + width / 2, y: y + height / 2 };
};

/** The set ids, lane ids and labels, sizes and places. */
export const shape = (document: SavedWorkflow, setId = 'order') => {
  const set = document.metadata.swimlanes![setId];
  return {
    at: set.at,
    length: set.length,
    lanes: set.lanes.map((lane) => [lane.label, lane.size])
  };
};
