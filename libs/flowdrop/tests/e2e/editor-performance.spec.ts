/**
 * E2E Test: Editor Rendering Performance
 *
 * Loads a large workflow (500 default nodes chained via trigger ports) and
 * measures how long the editor takes to mount and render it. This is an
 * example/benchmark harness, not a hard pass/fail gate — the thresholds are
 * generous and exist mainly to catch order-of-magnitude regressions. Actual
 * timings are logged so they can be tracked over time.
 *
 * The workflow is built by createChainedTriggerWorkflow() and is also served
 * by MSW at GET /api/flowdrop/workflows/perf-500-chain.
 *
 * Run just this file:  pnpm exec playwright test editor-performance
 */

import { test, expect } from '@playwright/test';
import { waitForEditor, getNodeCount } from './helpers/editor-helpers';

const NODE_COUNT = 500;

// Generous ceilings — tune to your hardware/CI. Intended to flag regressions,
// not to assert a specific frame budget.
const MOUNT_BUDGET_MS = 20_000;

test.describe('Editor Performance — large graph', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test(`renders ${NODE_COUNT} trigger-chained nodes within budget`, async ({ page }) => {
    const start = Date.now();

    await page.goto(`/test/editor?workflow=perf&count=${NODE_COUNT}`);
    await page.waitForSelector('[data-testid="editor-test"]', { timeout: 30_000 });
    await waitForEditor(page);

    // First node painted
    await page.waitForSelector('.svelte-flow__node', { timeout: 30_000 });
    const firstNodeMs = Date.now() - start;

    // All nodes present in the DOM. NOTE: the editor does NOT set
    // onlyRenderVisibleElements, so every node is mounted regardless of
    // viewport — this waits for the full set.
    await expect
      .poll(() => getNodeCount(page), { timeout: MOUNT_BUDGET_MS, intervals: [250] })
      .toBe(NODE_COUNT);
    const allNodesMs = Date.now() - start;

    // Browser-side paint/load timing for context.
    const nav = await page.evaluate(() => {
      const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      return entry
        ? {
            domContentLoaded: Math.round(entry.domContentLoadedEventEnd),
            load: Math.round(entry.loadEventEnd)
          }
        : null;
    });

    // The tally beside the zoom controls reflects node count and the trigger-chain connections (N-1).
    const tally = page.locator('.fd-zoom-status__count');
    if (await tally.count()) {
      await expect(tally).toHaveAttribute(
        'aria-label',
        `${NODE_COUNT} nodes · ${NODE_COUNT - 1} connections`,
        { timeout: 5000 }
      );
    }

    console.log('\n── Editor perf (large graph) ──────────────────────────');
    console.log(`  nodes:                 ${NODE_COUNT}`);
    console.log(`  first node painted:    ${firstNodeMs} ms`);
    console.log(`  all nodes in DOM:      ${allNodesMs} ms`);
    if (nav) {
      console.log(`  DOMContentLoaded:      ${nav.domContentLoaded} ms`);
      console.log(`  load event:            ${nav.load} ms`);
    }
    console.log('───────────────────────────────────────────────────────\n');

    expect(allNodesMs).toBeLessThan(MOUNT_BUDGET_MS);
  });

  test('panning a large graph stays responsive', async ({ page }) => {
    await page.goto(`/test/editor?workflow=perf&count=${NODE_COUNT}`);
    await waitForEditor(page);
    await page.waitForSelector('.svelte-flow__node', { timeout: 30_000 });

    const pane = page.locator('.svelte-flow__pane');
    const box = await pane.boundingBox();
    if (!box) throw new Error('canvas pane not found');

    // Down from the middle to the first empty spot: a press on a card drags the card.
    const cx = box.x + box.width / 2;
    const cy = await page.evaluate(
      ([x, y]) => {
        while (!document.elementFromPoint(x, y)?.classList.contains('svelte-flow__pane')) y += 3;
        return y;
      },
      [cx, box.y + box.height / 2]
    );
    const view = page.locator('.svelte-flow__viewport');
    const before = await view.getAttribute('style');

    // Drag-pan the canvas and time it. xyflow moves the viewport via a single
    // CSS transform, so this should not scale with node count.
    const start = Date.now();
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(cx - i * 30, cy - i * 20);
    }
    await page.mouse.up();
    const panMs = Date.now() - start;

    console.log(`\n  pan (${NODE_COUNT} nodes, 10 steps): ${panMs} ms\n`);

    await expect(view).not.toHaveAttribute('style', before ?? '');
    // Editor should still be interactive afterwards.
    expect(await getNodeCount(page)).toBe(NODE_COUNT);
  });
});

test.describe('Editor Performance — large graph with a bus', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name === 'Mobile Chrome', 'Editor requires desktop-width viewport');
  });

  test('dragging a card stays responsive, and only an attached one moves wires', async ({
    page
  }) => {
    await page.goto(`/test/editor?workflow=perf&bus=1&count=${NODE_COUNT}`);
    await waitForEditor(page);
    await expect
      .poll(() => getNodeCount(page), { timeout: MOUNT_BUDGET_MS, intervals: [250] })
      .toBe(NODE_COUNT);
    const wires = () =>
      page.getByTestId('bus-wire').evaluateAll((paths) => paths.map((p) => p.getAttribute('d')));
    await expect.poll(async () => (await wires()).length).toBe(3);

    const timeDrag = async (id: string) => {
      const box = await page.locator(`.svelte-flow__node[data-id="${id}"]`).boundingBox();
      if (!box) throw new Error(`node ${id} not found`);
      const [x, y] = [box.x + box.width / 2, box.y + 8];
      const start = Date.now();
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(x, y + i * 4);
      await page.mouse.up();
      return Date.now() - start;
    };

    const before = await wires();
    const unattachedMs = await timeDrag('step-252');
    expect(await wires()).toEqual(before);
    const attachedMs = await timeDrag('step-249');
    await expect.poll(wires).not.toEqual(before);

    console.log(
      `\n  drag (${NODE_COUNT} nodes, 10 steps): ${unattachedMs} ms off the bus, ` +
        `${attachedMs} ms on it\n`
    );
    expect(Math.max(unattachedMs, attachedMs)).toBeLessThan(MOUNT_BUDGET_MS);
  });

  test('letting go of a card with four busy buses, against none and one', async ({ page }) => {
    const times: Record<number, number> = {};
    for (const buses of [0, 1, 4]) {
      await page.goto(`/test/editor?workflow=perf&bus=${buses}&count=${NODE_COUNT}`);
      await waitForEditor(page);
      await expect
        .poll(() => getNodeCount(page), { timeout: MOUNT_BUDGET_MS, intervals: [250] })
        .toBe(NODE_COUNT);
      await expect(page.getByTestId('bus-path')).toHaveCount(buses);

      // A card on no bus, so only the store change itself costs.
      const box = await page.locator('.svelte-flow__node[data-id="step-253"]').boundingBox();
      if (!box) throw new Error('step-253 not found');
      const [x, y] = [box.x + box.width / 2, box.y + 8];
      const runs: number[] = [];
      for (let run = 0; run < 3; run++) {
        const from = y + run * 8;
        await page.mouse.move(x, from);
        await page.mouse.down();
        await page.mouse.move(x, from + 8, { steps: 2 });
        const start = Date.now();
        await page.mouse.up();
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
        );
        runs.push(Date.now() - start);
      }
      times[buses] = runs.sort((a, b) => a - b)[1];
    }

    console.log(
      `\n  let go of a card (${NODE_COUNT} nodes, median of 3): ${times[0]} ms no bus, ` +
        `${times[1]} ms one bus, ${times[4]} ms four buses of 12 lines\n`
    );
    expect(times[4]).toBeLessThan(MOUNT_BUDGET_MS);
  });
});
