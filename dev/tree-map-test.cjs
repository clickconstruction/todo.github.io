// Run with Node and Playwright installed, optionally WEBKIT=1. Every request is served
// from the checkout or blocked. Only the browser mock is used, even for save and reload.
const { chromium, webkit } = require(process.env.PW_MODULE || 'playwright');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const env = process.env,
  base = 'http://localhost:8073';
const dir = __dirname + '/..',
  fail = [];
(async () => {
  const browser = await (env.WEBKIT ? webkit : chromium).launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } });
  await ctx.route('**/*', async (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      name = u.pathname.slice(1) || 'index.html';
    if (u.origin !== base || req.method() !== 'GET' || name.includes('..')) return route.abort();
    if (name === 'config.local.js') return route.fulfill({ contentType: 'application/javascript', body: '' });
    const file = dir + '/' + name;
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (err) => {
    console.log(err.stack);
    fail.push(err.message);
  });
  p.on('console', (msg) => {
    if (msg.type() === 'error') console.log('error', msg.text().slice(0, 180));
  });
  p.setDefaultTimeout(6000);
  const root = p.locator('[data-tree-map]'),
    L = (s) => root.locator(s),
    act = (a) => L('[data-act="' + a + '"]'),
    node = (id) => L('.node[data-id="' + id + '"]');
  const wait = (ms) => p.waitForTimeout(ms);
  try {
    await p.goto(base + '/?mock#horizons/tree/trA', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await L('.node').first().waitFor({ timeout: 10000 });
    await wait(250);
    console.log('loaded', await L('.node').count(), 'errors', fail);
    const check = (q, m) => {
        assert(q, m);
        console.log('PASS', m);
      },
      click = async (a) => {
        await act(a).first().click();
        await idle();
      },
      idle = async () => {
        await wait(80);
        await L('#surface[aria-busy=true]').waitFor({ state: 'hidden' });
      };
    const task = (title) => p.evaluate((t) => __mock.tables.tasks.find((x) => x.title === t), title);
    const title = 'Validate & test <idea>';
    await L('.stage[data-column="1"]').click({ button: 'right' });
    await L('#cardTitle').fill(title);
    await L('#cardNote').fill('Original text');
    await L('#cardForm button[type=submit]').click();
    await idle();
    const created = await task(title);
    check(
      created?.notes === 'Original text' && (await L('.node').count()) === 9,
      'Right click creates a saved card and description',
    );
    const id = 'task:' + created.id;
    await node(id).click();
    await L('#pop h2 button').click();
    await L('#editName').fill('Fresh name');
    await L('#editNote').fill('New note');
    await L('#detailsForm button[type=submit]').click();
    await idle();
    check((await task('Fresh name'))?.notes === 'New note', 'Inline edit saves both fields');
    await click('history');
    await click('restoreText');
    check((await task(title))?.notes === 'Original text', 'Restore revision');
    await click('pursue');
    check((await node(id).innerText()).includes('In progress'), 'Start working');
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await node(id).waitFor();
    check((await node(id).innerText()).includes('In progress'), 'Reopen retains card and progress');
    await node(id).click();
    await click('unlocks');
    await L('#name').fill('Downstream');
    await L('#name').press('Enter');
    await idle();
    const down = await task('Downstream');
    const waitFor = () =>
      p.evaluate(
        ([a, b]) => __mock.tables.task_waits.some((w) => w.task_id === b && w.waits_for === a),
        [created.id, down.id],
      );
    check(await waitFor(), 'After links in correct direction');
    await node('task:' + down.id).click();
    await click('unlocks');
    await click('switchMode');
    await L('#name').fill(title);
    await L('#name').press('Enter');
    await idle();
    check(/loop|cycle/i.test(await L('#invalid').innerText()), 'Reject dependency cycle');
    await click('close');
    await node(id).click();
    await click('unlink');
    check(!(await waitFor()), 'Unlink');
    await L('nav [data-act=undo]').click();
    await idle();
    check(await waitFor(), 'Undo unlink');
    await node(id).click();
    await click('parallel');
    await L('#name').fill('Peer');
    await L('#name').press('Enter');
    await idle();
    const peer = await task('Peer');
    check(
      peer &&
        !(await p.evaluate(
          (id) => __mock.tables.task_waits.some((w) => w.task_id === id || w.waits_for === id),
          peer.id,
        )),
      'Alongside creates an independent peer',
    );
    await node(id).click();
    await click('requires');
    await L('#name').fill('Gate test');
    await L('#settings summary').click();
    await L('#kind').selectOption({ label: 'Milestone' });
    await L('#name').press('Enter');
    await idle();
    check((await node(id).innerText()).includes('Locked'), 'Milestone prerequisite locks card');
    await L('.node').filter({ hasText: 'Gate test' }).click();
    await click('finish');
    check(!(await node(id).innerText()).includes('Locked'), 'Completing a milestone unlocks a card');
    await click('dest');
    await L('#results button').first().click();
    check((await L('#rail').innerText()).includes('Measure driveway'), 'Destination traces to earliest action');
    await click('endTrace');
    await L('.tools [data-act=six]').click();
    await L('#plan').waitFor();
    const start = await L('.priority').count();
    await click('suggest');
    check((await L('.priority').count()) === 6, 'Six includes existing off-tree cards and caps suggestions at six');
    await click('undoPlan');
    check((await L('.priority').count()) === start, 'Plan Undo');
    await click('suggest');
    await click('approve');
    await L('.tools [data-act=six]').click();
    await L('#plan').waitFor();
    check((await L('.priority').count()) === 6, 'Six saves after approval and reloads');
    await L('#plan .planBottom [data-act=cancel]').click();
    await node(id).click();
    await L('button[data-act=nudge][data-id="3"]').click();
    await idle();
    check(
      await p.evaluate(
        (id) => __mock.tables.tree_items.some((i) => i.item_id === id && i.stage_id === 'trAs3'),
        created.id,
      ),
      'Move to next column',
    );
    await L('nav [data-act=undo]').click();
    await idle();
    await act('fit').click();
    const drag = async (a, b) => {
      const r = await a.boundingBox();
      await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 12 });
      await p.mouse.up();
      await idle();
    };
    const cv = await L('#canvas').boundingBox();
    await drag(node('task:' + peer.id).locator('.port'), { x: cv.x + cv.width * 0.82, y: cv.y + 70 });
    await L('#name').fill('Drop test');
    await L('#name').press('Enter');
    await idle();
    check(!!(await task('Drop test')), 'Drop connector on empty space');
    await node(id).click();
    await click('finish');
    check(
      (await node(id).innerText()).includes('Completed') &&
        !(await node('task:' + down.id).innerText()).includes('Locked'),
      'Card completion unlocks the next step',
    );
    await click('classic');
    await p.locator('[data-tb=interactive]').click();
    await node(id).waitFor();
    check(true, 'Classic roundtrip');
    await p.evaluate(() => (location.hash = '#horizons/tree/trB'));
    await act('proposals').waitFor();
    await click('proposals');
    await click('dismiss');
    check(!(await act('proposals').count()), 'Dismiss proposal');
    await L('nav [data-act=undo]').click();
    await idle();
    await click('proposals');
    await click('accept');
    check(!(await act('proposals').count()), 'Restore and accept proposal');
    await p.setViewportSize({ width: 390, height: 780 });
    await wait(250);
    await L('#list .stage [data-act=addCard]').first().click();
    check(await L('#cardNote').isVisible(), 'Mobile add with description');
    await L('#cardForm [data-act=cancel]').click();
    await L('.tools [data-act=six]').click();
    await L('#plan').waitFor();
    check(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Narrow layout fits');
    await p.setViewportSize({ width: 1280, height: 800 });
    await L('.planBottom [data-act=cancel]').click();
    await p.evaluate(() => (location.hash = '#horizons/tree/trA'));
    await node(id).waitFor();
    await wait(200);
    if (!(await L('#canvas').isVisible())) await click('list');
    await click('fit');
    const trigger = async (type, label) => {
      await click('add');
      await L('#name').fill(label);
      await L('#settings summary').click();
      await L('#kind').selectOption({ label: type });
      await L('#name').press('Enter');
      await idle();
      check(await L('.node').filter({ hasText: label }).isVisible(), 'Create ' + type);
    };
    await trigger('Destination', 'Final result');
    await trigger('Goal', 'Revenue goal');
    await trigger('Project', 'Pilot project');
    const item = (t) => L('.node').filter({ hasText: t });
    const mid = async (l) => {
      let r = await l.boundingBox();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    await drag(item('Revenue goal').locator('.port'), await mid(item('Final result')));
    check((await item('Final result').innerText()).includes('Locked'), 'Drag connector onto destination');
    await item('Revenue goal').click();
    await click('unlocks');
    await click('switchMode');
    await click('pick');
    await item('Pilot project').click();
    await idle();
    check((await item('Pilot project').innerText()).includes('Locked'), 'Link using pick on tree');
    await click('add');
    await click('switchMode');
    await L('#name').fill('Call GVEC');
    await L('#name').press('Enter');
    await idle();
    check((await item('Call GVEC').count()) === 1, 'Add existing item from library');
    await item('Call GVEC').click();
    await click('detach');
    check(!(await item('Call GVEC').count()), 'Remove only its placement');
    await click('fit');
    const scale = await L('#percent').innerText();
    await click('in');
    check(scale !== (await L('#percent').innerText()), 'Zoom works');
    await click('fit');
    await click('search');
    await L('#query').fill('Revenue goal');
    await L('#query').press('Enter');
    check((await L('#pop h2').innerText()).includes('Revenue goal'), 'Jump by search');
    await click('close');
    await click('fit');
    await click('full');
    await wait(200);
    check((await L('#surface.focus').count()) === 1, 'Full-screen view');
    await click('full');
    await wait(200);
    await L('.tools [data-act=six]').click();
    await L('#plan').waitFor();
    const listBefore = await L('.priority strong').allTextContents();
    await L('.priority [data-act=lower]').first().click();
    await click('approve');
    await L('.tools [data-act=six]').click();
    await L('#plan').waitFor();
    check((await L('.priority strong').allTextContents())[0] === listBefore[1], 'Reordered Six survives reopening');
    await L('.priority [data-act=lower]').first().click();
    await p.evaluate(() => __mock.tables.daily_reviews.find((r) => r.focus?.length === 6).focus.pop());
    await click('approve');
    check((await L('.saveError').innerText()).includes('changed elsewhere'), 'Concurrent plan change protected');
    await L('.planBottom [data-act=cancel]').click();
    await node('task:tx2').click();
    await L('.editable[data-id=note]').click();
    await L('#editNote').fill('My draft');
    const busyReason = await p.evaluate(async () => {
      const { app } = await import('/js/state.js');
      app.render();
      return (await import('/js/updates.js')).busyReason();
    });
    check(
      (await L('#editNote').inputValue()) === 'My draft' && busyReason === 'typing',
      'Redraw and update protection for edits',
    );
    await p.keyboard.press('Escape');
    check(!(await L('#editNote').count()), 'Escape cancels edit');
    await click('close');
    await click('stage');
    await p.locator('#sheet2 [name=answer]').fill('Last stage');
    await p.locator('#sheet2 [name=answer]').press('Enter');
    await wait(200);
    check((await L('.stage').count()) === 5, 'Add stage');
    await p.setViewportSize({ width: 360, height: 720 });
    await wait(120);
    check((await L('#list').isVisible()) && !(await p.locator('.search-fab').isVisible()), 'Phone list and toolbar');

    assert.deepEqual(fail, []);
  } catch (e) {
    console.error(e.stack, (await p.locator('body').innerText()).slice(-450));
    console.log(
      'map',
      await root.evaluate((h) => h.shadowRoot.innerHTML.slice(-700), null, { timeout: 700 }).catch(() => ''),
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
