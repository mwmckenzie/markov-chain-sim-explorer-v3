/**
 * Browser test of the built site. Needs "npm run build" first, and Chrome.
 * Usage: node tests/browser.mjs [folder for pictures]   (SITE=<address> tests a published site instead of dist/)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2] ?? 'test-results';
mkdirSync(out, { recursive: true });
const server = process.env.SITE ? null : await preview({ preview: { port: 4402 }, logLevel: 'error' });
const SITE = process.env.SITE ?? server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
const check = (name, ok, more = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more !== '' ? `: ${more}` : ''}`);
};

async function open(options) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  page.setDefaultTimeout(8000);
  await page.goto(SITE);
  await page.waitForFunction(() => document.querySelector('#network')?.network && document.fonts.status === 'loaded');
  await page.waitForTimeout(300);
  return { page, context, errors };
}
const net = (p, f, arg) => p.evaluate(([f, arg]) => new Function('n', 'arg', `return ${f}`)(document.querySelector('#network').network, arg), [f, arg]);
const place = (p, label) => net(p, "(() => { const i = n.dots.findIndex((d) => d.label === arg && d.kind !== 'connector'); return n.toScreen(n.dots[i].x, n.dots[i].y) })()", label);
const button = (p, k) => net(p, '(() => { const c = n.controls(n.selected)[arg]; return [c.x, c.y] })()', k);
const camera = (p) => net(p, '({ ...n.camera })');
const run = async (p, weeks) => {
  for (let i = 0; i < weeks; i++) {
    await p.click('#multi');
    await p.waitForFunction(() => !document.querySelector('#network').network.busy);
  }
};
const drag = async (p, a, b, options) => {
  await p.mouse.move(...a);
  await p.mouse.down(options);
  await p.mouse.move(...b, { steps: 8 });
  await p.mouse.up(options);
};
const PART = 'Exposed Population';

async function mouse() {
  const { page: p, context, errors } = await open({ viewport: { width: 1600, height: 900 } });
  check('starts at day 0', (await p.innerText('#day-count')) === '0.0');
  // The second click is ignored, because the first day is still running.
  await p.evaluate(() => { document.querySelector('#step').click(); document.querySelector('#multi').click(); });
  await p.waitForTimeout(500);
  check('Step runs one day', (await net(p, 'n.machine.day')) === 1, await p.innerText('#day-count'));
  await run(p, 12);
  check('Multi-Step runs seven', (await p.innerText('#day-count')) === '85.0');

  const start = await camera(p);
  await p.mouse.move(800, 300);
  await p.mouse.wheel(0, 300);
  await p.waitForTimeout(700);
  check('the wheel scrolls the page', (await p.evaluate(() => scrollY)) > 100 && (await camera(p)).size === start.size);
  await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await p.keyboard.down('Control');
  await p.mouse.wheel(0, -100);
  await p.keyboard.up('Control');
  await p.waitForTimeout(1500);
  check('Ctrl and the wheel zoom one step', Math.abs((await camera(p)).size - 800) < 3);
  const c0 = await camera(p);
  await drag(p, [800, 300], [900, 400], { button: 'right' });
  const c1 = await camera(p);
  check('dragging moves the view with the mouse', Math.abs(c0.x - c1.x - (100 * 2 * c1.size) / 900) < 3 && Math.abs(c1.y - c0.y - (100 * 2 * c1.size) / 900) < 3);

  await p.click('#all');
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/network.png` });
  const outside = await net(p, "n.dots.filter((d) => d.x < -4000 && (() => { const [x, y] = n.toScreen(d.x, d.y); return x < 0 || y < 0 || x > 1600 || y > 900 })()).length");
  check('Whole network shows all of it', outside === 0);

  await p.mouse.click(...(await place(p, PART)));
  await p.mouse.click(...(await button(p, 1)));
  await p.waitForSelector('#chart:not([hidden])');
  const shown = await p.getAttribute('#plot', 'aria-label');
  check('the i opens the chart of the part', shown.startsWith(`${PART}: 85 days`), shown);
  const box = await p.locator('#chart').boundingBox();
  const spot = await place(p, PART);
  check('the chart leaves its part free', !(spot[0] > box.x - 20 && spot[0] < box.x + box.width && spot[1] > box.y && spot[1] < box.y + box.height));
  check('the chart lies inside the window', box.x >= 0 && box.y >= 0 && box.x + box.width <= 1600 && box.y + box.height <= 900);
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${out}/chart.png` });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#chart', { state: 'hidden' });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  check('Esc closes the chart, then deselects', (await net(p, 'n.selected')) === null);

  const from = await place(p, PART), to = [from[0] + 60, from[1] - 40];
  await drag(p, from, to);
  const now = await place(p, PART);
  check('a dragged part stays where it was put', Math.hypot(now[0] - to[0], now[1] - to[1]) < 1.5);
  await p.mouse.click(...(await button(p, 0)));
  await p.waitForTimeout(800);
  const later = await place(p, PART);
  check('an unlocked part finds its own place', Math.hypot(now[0] - later[0], now[1] - later[1]) > 5);
  await p.mouse.click(...(await button(p, 2)));
  check('the x deselects', (await net(p, 'n.selected')) === null);

  await p.click('#hide-legend');
  check('the legend closes', await p.isHidden('#legend'));
  await p.click('#show-legend');
  check('and opens again', await p.isVisible('#legend'));
  await p.click('#options');
  const small = await p.locator('#step').boundingBox();
  await p.click('#bigger');
  check('UI Scale makes the panels bigger', (await p.locator('#step').boundingBox()).width > small.width * 1.1);
  await p.screenshot({ path: `${out}/options.png` });

  await p.click('#full');
  await p.waitForFunction(() => document.fullscreenElement);
  await p.waitForTimeout(500);
  const before = await camera(p);
  await p.mouse.move(700, 300);
  await p.mouse.wheel(0, -100);
  await p.waitForTimeout(1200);
  check('in full screen the wheel alone zooms', (await camera(p)).size < before.size * 0.95);
  await p.click('#full');
  await p.waitForFunction(() => !document.fullscreenElement);

  await p.click('#down');
  await p.waitForTimeout(1200);
  check('How it works goes down the page', (await p.evaluate(() => scrollY)) > 500);
  await p.locator('#whole').scrollIntoViewIfNeeded();
  await p.click('[data-area=infect]');
  const day = await net(p, 'n.ticks');
  await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await p.waitForTimeout(300);
  const paused = await net(p, 'n.ticks');
  await p.waitForTimeout(400);
  check('it rests while out of sight', paused >= day && (await net(p, 'n.ticks')) === paused);
  await p.click('#reset');
  for (let i = 0; i < 30; i++) await p.click('#week');
  const people = await p.$$eval('#small .num', (all) => all.map((e) => Number(e.textContent)));
  check('the small machine keeps its thousand people', people.reduce((a, b) => a + b) === 1000, people.join(', '));
  check('no errors', !errors.length, errors.join(' | '));
  await context.close();
}

async function phone(name, width, height) {
  const { page: p, context, errors } = await open({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await p.screenshot({ path: `${out}/${name}.png` });
  check(`${name}: nothing sticks out sideways`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= width);
  await p.tap('#multi');
  await p.waitForTimeout(1100);
  check(`${name}: runs`, (await p.innerText('#day-count')) === '7.0');
  const touch = await context.newCDPSession(p), size = (await camera(p)).size, mid = height * 0.4;
  const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await send('touchStart', [width / 2 - 30, mid], [width / 2 + 30, mid]);
  for (let i = 1; i <= 6; i++) await send('touchMove', [width / 2 - 30 - i * 5, mid], [width / 2 + 30 + i * 5, mid]);
  await send('touchEnd');
  check(`${name}: two fingers zoom`, Math.abs((await camera(p)).size / size - 0.5) < 0.03);
  await p.tap('#all');
  await p.waitForTimeout(2500);
  const [x, y] = await place(p, PART);
  await p.touchscreen.tap(x, y);
  await p.waitForTimeout(100);
  check(`${name}: a tap selects a part`, (await net(p, 'n.selected')) !== null);
  await p.touchscreen.tap(...(await button(p, 1)));
  await p.waitForTimeout(200);
  const box = await p.locator('#chart').boundingBox();
  check(`${name}: the chart fits`, box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
  const a = await place(p, PART), b = [a[0] + 30, a[1] + 50];
  await send('touchStart', a);
  await send('touchMove', [a[0] + 15, a[1] + 25]);
  await send('touchMove', b);
  await send('touchEnd');
  const moved = await place(p, PART);
  check(`${name}: a finger moves the selected part`, Math.hypot(moved[0] - b[0], moved[1] - b[1]) < 2);
  await p.waitForTimeout(100);
  await p.screenshot({ path: `${out}/${name}-chart.png` });
  await p.screenshot({ path: `${out}/${name}-page.png`, fullPage: true });
  check(`${name}: no errors`, !errors.length, errors.join(' | '));
  await context.close();
}

const results = await Promise.allSettled([mouse(), phone('phone', 390, 844), phone('phone-on-its-side', 844, 390), phone('tablet', 820, 1180)]);
for (const r of results) if (r.status === 'rejected') check('ran to the end', false, r.reason.message);
await browser.close();
await server?.close();
console.log(failed ? `${failed} failed` : 'All good.');
process.exit(failed ? 1 : 0);
