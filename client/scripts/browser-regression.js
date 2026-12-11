import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const client = new URL(process.env.IMPACTLENS_BROWSER_URL ?? 'http://127.0.0.1:5173');
const api = new URL('/api/projects', process.env.IMPACTLENS_API_URL ?? 'http://127.0.0.1:3000').href;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 200, url);
  return (await response.json()).data;
}

async function holdOnce(page, url, { fail = false } = {}) {
  const started = Promise.withResolvers();
  const released = Promise.withResolvers();
  const delivered = Promise.withResolvers();
  await page.route(url, async (route) => {
    try {
      const response = fail ? null : await route.fetch({ timeout: 10000 });
      if (response) assert.equal(response.status(), 200, url);
      started.resolve(response ? (await response.json()).data : null);
      await released.promise;
      if (fail) await route.abort('failed');
      else {
        try {
          await route.fulfill({ response });
        } catch (error) {
          if (!/Invalid InterceptionId|interception is already handled|cancel|aborted/i.test(error.message)) throw error;
        }
      }
      delivered.resolve();
    } catch (error) {
      errors.push(error.message);
      started.resolve();
      delivered.resolve();
    }
  }, { times: 1 });
  const bounded = (promise, phase) => Promise.race([
    promise, delay(12000, undefined, { ref: false }).then(() => { throw new Error(`Timed out ${phase} ${url}`); }),
  ]);
  return { started: bounded(started.promise, 'holding'), release: released.resolve, delivered: () => bounded(delivered.promise, 'delivering') };
}

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (error) => errors.push(error.message));
  const panel = page.getByRole('complementary', { name: 'Change impact' });
  const picker = panel.getByRole('combobox', { name: 'Analyze component', exact: true });
  const tabs = page.getByRole('navigation', { name: 'Project sections' });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const radius = (value) => panel.getByText(value, { exact: true });
  const node = (id) => page.locator(`.react-flow__node[data-id="${id}"]`);
  const commerce = 'Commerce Platform — Demo';
  const mesh = 'Service Mesh — Demo';
  const projects = await get(api);
  const [commerceProject, meshProject] = [commerce, mesh].map((name) => {
    const matches = projects.filter((project) => project.name === name);
    assert.equal(matches.length, 1, `Seed exactly one project named ${name} before running this check`);
    return matches[0];
  });
  const projectUrl = `${api}/${commerceProject._id}`;
  const graph = await get(`${projectUrl}/graph`);
  const ids = Object.fromEntries(graph.components.map(({ _id, name }) => [name, _id]));
  const postgres = ids.PostgreSQL;
  const analytics = ids['Analytics Service'];
  const postgresUrl = `${projectUrl}/analysis/impact/${postgres}`;

  await page.goto(new URL('/projects', client).href);
  await page.getByRole('link', { name: mesh, exact: true }).waitFor();
  await page.getByRole('link', { name: commerce, exact: true }).click();
  await picker.waitFor();
  assert.equal(await page.locator('.react-flow__node').count(), 12);
  await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge-path').length === 16);
  await panel.getByText('No circular dependencies detected.', { exact: true }).waitFor();

  const old = await holdOnce(page, postgresUrl);
  await picker.selectOption(postgres);
  await panel.getByText('Analyzing impact…', { exact: true }).waitFor();
  const oldReport = await old.started;
  assert.equal(oldReport.selectedComponent._id, postgres);
  assert.equal(oldReport.totalImpactedCount, 6);
  const analyticsReply = page.waitForResponse(`${projectUrl}/analysis/impact/${analytics}`);
  await picker.selectOption(analytics);
  assert.equal((await analyticsReply).status(), 200);
  await radius('0%').waitFor();
  old.release();
  await old.delivered();
  await settle(page);
  assert.equal(await picker.inputValue(), analytics);
  assert.equal(await radius('54.55%').count(), 0);
  assert.equal(await radius('0%').count(), 1);
  assert.equal(await node(analytics).locator('[data-impact="selected"]').count(), 1);
  assert.equal(await page.locator('[data-impact="direct"], [data-impact="indirect"], g[data-edge-kind="path"]').count(), 0);
  console.log('PASS late real PostgreSQL response cannot supersede Analytics Service');

  await picker.selectOption(postgres);
  await radius('54.55%').waitFor();
  const order = node(ids['Order Service']);
  const position = () => order.evaluate((element) => element.style.transform);
  const before = await position();
  const bounds = await order.boundingBox();
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y - 12, { steps: 6 });
  await page.mouse.up();
  const dragged = await position();
  assert.notEqual(dragged, before);

  const refresh = await holdOnce(page, projectUrl, { fail: true });
  await button('Refresh architecture').click();
  await refresh.started;
  await page.getByText(/previous graph is visible while analysis is paused/).waitFor();
  assert.ok(await picker.isDisabled());
  assert.equal(await radius('54.55%').count(), 0);
  assert.equal(await position(), dragged);
  refresh.release();
  await refresh.delivered();
  await page.getByText(/Showing the last successfully loaded graph\. Analysis may be stale/).waitFor();
  assert.ok(await picker.isDisabled());
  assert.equal(await radius('54.55%').count(), 0);
  assert.equal(await position(), dragged);
  await page.getByRole('alert').getByRole('button', { name: 'Refresh architecture', exact: true }).click();
  await radius('54.55%').waitFor();
  assert.ok(await picker.isEnabled());
  assert.equal(await picker.inputValue(), postgres);
  assert.equal(await position(), dragged);
  console.log('PASS refresh pauses analysis, marks stale data and preserves the drag on recovery');

  await picker.selectOption(analytics);
  await radius('0%').waitFor();
  const pendingExit = await holdOnce(page, postgresUrl);
  await picker.selectOption(postgres);
  assert.equal((await pendingExit.started).selectedComponent._id, postgres);
  await tabs.getByRole('link', { name: 'Components', exact: true }).click();
  await page.getByRole('heading', { name: 'Components', exact: true }).waitFor();
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('link', { name: mesh, exact: true }).click();
  pendingExit.release();
  await pendingExit.delivered();
  await panel.getByText('2 cyclic groups in this project', { exact: true }).waitFor();
  assert.equal(await page.locator('.react-flow__node').count(), 8);
  await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge-path').length === 9);
  assert.equal(await picker.inputValue(), '');
  assert.equal(await radius('54.55%').count(), 0);
  const groups = await panel.getByRole('button', { name: /Focus group/ }).locator('small').allTextContents();
  assert.deepEqual(groups, ['Service A · Service B · Service C', 'Service D · Service E']);
  const meshGraph = await get(`${api}/${meshProject._id}/graph`);
  await picker.selectOption(meshGraph.components.find(({ name }) => name === 'Shared Database')._id);
  await radius('85.71%').waitFor();
  console.log('PASS tab exit and project switch isolate pending requests; Service Mesh groups and impact match');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
