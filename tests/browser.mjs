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
  // Most checks run fast, to save time.
  const speed = await net(page, 'n.speed');
  await net(page, "(n.speed = 'fast')");
  return { page, context, errors, speed };
}
const net = (p, f, arg) => p.evaluate(([f, arg]) => new Function('n', 'arg', `return ${f}`)(document.querySelector('#network').network, arg), [f, arg]);
const place = (p, name) => net(p, "(() => { const d = n.dots.find((d) => d.name === arg); return n.toScreen(d.x, d.y) })()", name);
const selected = (p) => net(p, "n.selected === null ? null : n.dots[n.selected].name");
const numbers = (p) => net(p, 'n.machine.state.map((s) => s.history.join()).join()');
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
const PART = 'Exposed people';
const day = (p) => net(p, 'n.machine.day');

const desktop = { viewport: { width: 1600, height: 900 } };

async function running() {
  const { page: p, context, errors, speed } = await open(desktop);
  check('starts at day 0', (await p.innerText('#day-count')) === '0');
  const paces = await net(p, "(() => { const m = n.machine, all = ['slow', 'normal', 'fast'].map((s) => { n.speed = s; n.run(10); let k = 0; while (n.busy && k < 1e4) { n.tick(); k++; } return k / 10; }); n.reset(m); m.day -= 30; for (const s of m.state) s.history.length = 0; return all })()");
  check('a day takes 1 second, a fifth, or a thirtieth', paces.every((v, i) => Math.abs(v / [60, 12, 2][i] - 1) < 0.1), paces.join());
  await p.click('#reset-model');
  // The second click is ignored, because the first day is still running.
  await p.evaluate(() => { document.querySelector('#step').click(); document.querySelector('#multi').click(); });
  await p.waitForTimeout(500);
  check('1 day runs one day', (await p.innerText('#day-count')) === '1');
  await p.click('#longer');
  await p.click('#longer');
  check('the long step can be changed', (await p.innerText('#multi')) === '14 days');
  await run(p, 2);
  check('and runs that many days', (await day(p)) === 29);
  await p.click('#tab-model');
  await p.fill('#length', '45');
  await p.press('#length', 'Tab');
  check('also to any number', (await p.innerText('#multi')) === '45 days');

  check('starts slowly, with small panels', speed === 'slow' && (await p.getAttribute('[data-speed=slow]', 'aria-pressed')) === 'true' && (await p.getAttribute('[data-size="0.875"]', 'aria-pressed')) === 'true');
  await p.click('[data-speed=fast]');
  await p.click('#play');
  await p.waitForTimeout(1200);
  await p.click('#play');
  await p.waitForTimeout(100);
  const stopped = await day(p);
  await p.waitForTimeout(300);
  check('Play runs until Pause', stopped > 45 && (await day(p)) === stopped && (await p.innerText('#play')) === 'Play', stopped);

  await p.check('#repeat');
  await p.click('#reset-model');
  check('Reset goes back to day 0', (await day(p)) === 0);
  await run(p, 2);
  const first = await numbers(p);
  await p.click('#reset-model');
  await run(p, 2);
  check('the same run can be repeated', (await numbers(p)) === first);
  await p.uncheck('#repeat');
  await p.click('#reset-model');
  await run(p, 2);
  check('or a new one is made', (await numbers(p)) !== first);

  check('people never get lost', (await net(p, "n.dots.reduce((sum, d, i) => sum + (d.kind === 'node' && / (people|cases)$/.test(d.name) && !d.name.startsWith('All') ? n.machine.state[i].pool : 0), 0)")) === 100000);
  const file = p.waitForEvent('download');
  await p.click('#csv');
  const { readFileSync } = await import('node:fs');
  const rows = readFileSync(await (await file).path(), 'utf8').split('\r\n');
  check('the numbers can be downloaded', rows.length === 91 && rows[0].split(',').length === 108 && rows[90].startsWith('90,'), `${rows.length - 1} days`);

  await p.fill('#exposed', '500');
  await p.press('#exposed', 'Tab');
  check('people exposed at the start wait for a reset', (await day(p)) === 90 && (await p.isVisible('#exposed-note')));
  await p.click('#reset-model');
  await p.locator('#spread').fill('2');
  await run(p, 1);
  const peak = await net(p, "Math.max(...n.machine.state[n.dots.findIndex((d) => d.name === 'Exposed people')].history)");
  check('a disease that spreads more easily makes a larger outbreak', peak > 5000, peak);
  await p.screenshot({ path: `${out}/model.png` });
  await p.click('#use-covid');
  check('Covid-19 puts the numbers back', (await p.inputValue('#exposed')) === '10' && (await p.inputValue('#spread')) === '1' && (await p.getAttribute('#use-covid', 'aria-pressed')) === 'true');

  await p.click('#reset-model');
  await p.click('#use-old');
  check('the numbers of version 2 can be used', (await p.getAttribute('#use-old', 'aria-pressed')) === 'true' && (await net(p, '[143, 22].map((i) => n.machine.state[i].pool)')).join() === '37768,62222');
  await p.click('#tune');
  await p.locator('[aria-label="Not infected: Vaccinated people"][type=range]').fill('30000');
  const pools = () => net(p, "[143, 22, 199, 119].map((i) => n.machine.state[i].pool)");
  const people = await pools();
  check('moving a group makes the others follow', people[2] === 30000 && people[3] === 10 && people[0] + people[1] === 69990, people.join());
  await p.screenshot({ path: `${out}/settings.png` });
  await p.click('[aria-label="Hold Susceptible people"]');
  await p.locator('[aria-label="Not infected: Recovered people"][type=number]').fill('60000');
  await p.press('[aria-label="Not infected: Recovered people"][type=number]', 'Tab');
  const later = await pools();
  check('a held group stays', later[0] === people[0] && later[1] === 60000 && later.reduce((a, b) => a + b) === 100000, later.join());
  for (const kind of ['source', 'splitter', 'adjuster']) {
    await p.click(`#tune-${kind}`);
    await p.waitForTimeout(100);
    await p.screenshot({ path: `${out}/settings-${kind}.png` });
  }
  await p.click('#tune-splitter');
  await p.locator('[aria-label="Course of the disease: Deaths after critical care"][type=range]').fill('40');
  check('a chance works at once', Math.abs((await net(p, 'n.machine.state[33].chance')) - 0.4) < 1e-6);
  await p.click('#tuner-original');
  check('Covid-19 numbers resets all', (await pools()).join() === '99990,0,0,10' && Math.abs((await net(p, 'n.machine.state[33].chance')) - 0.49) < 1e-6);
  await p.click('#tuner-close');
  check('the settings window closes', await p.isHidden('#tuner'));

  await p.click('#fold');
  check('the controls fold away', (await p.isHidden('#step')) && (await p.isVisible('#play')));
  await p.click('#fold');
  await p.click('#hide');
  check('the panel hides', await p.isHidden('#panel'));
  await p.click('#show');
  await p.click('#tab-look');
  const before = (await p.locator('#play').boundingBox()).height;
  await p.click('[data-size="1.2"]');
  check('the panels can be larger', (await p.locator('#play').boundingBox()).height > before * 1.15);
  await p.screenshot({ path: `${out}/large.png` });
  await p.uncheck('[data-option=names]');
  await p.uncheck('[data-option=numbers]');
  await p.waitForTimeout(700);
  check('names can be switched off', (await net(p, 'n.labels.filter((l) => l.shown).length')) === 0);
  await p.click('#tab-key');
  await p.keyboard.press('ArrowRight');
  check('the arrow keys change the tab', await p.isVisible('#model'));
  await p.click('#tab-key');
  await p.click('#kinds button >> nth=2');
  check('a kind of part can be picked out', (await net(p, 'n.kind')) === 'sensor');
  check('running: no errors', !errors.length, errors.join(' | '));
  await context.close();
}

async function looking() {
  const { page: p, context, errors } = await open(desktop);
  await run(p, 12);
  const outside = await net(p, "n.dots.filter((d) => d.x < -4000 && (() => { const [x, y] = n.toScreen(d.x, d.y); return x < 0 || y < 0 || x > 1600 || y > 900 })()).length");
  check('opens with the whole network', outside === 0);
  check('all groups have their name', (await net(p, "n.labels.filter((l) => l.shown && / (people|cases)$/.test(n.dots[l.i].name) && n.dots[l.i].kind === 'node').length")) >= 9);

  const start = await camera(p);
  await p.mouse.move(800, 300);
  await p.mouse.wheel(0, 300);
  await p.waitForTimeout(700);
  check('the wheel scrolls the page', (await p.evaluate(() => scrollY)) > 100 && (await camera(p)).size === start.size);
  await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await p.click('#in');
  await p.waitForTimeout(900);
  const closer = await camera(p);
  await p.mouse.move(800, 300);
  await p.keyboard.down('Control');
  await p.mouse.wheel(0, -100);
  await p.keyboard.up('Control');
  await p.waitForTimeout(900);
  const c0 = await camera(p);
  check('the button and Ctrl with the wheel zoom', closer.size < start.size && c0.size < closer.size);
  await drag(p, [1300, 700], [1400, 760], { button: 'right' });
  const c1 = await camera(p);
  check('dragging moves the view with the mouse', Math.abs(c0.x - c1.x - (100 * 2 * c1.size) / 900) < 3 && Math.abs(c1.y - c0.y - (60 * 2 * c1.size) / 900) < 3);
  await p.click('#all');
  await p.waitForTimeout(1300);

  await p.mouse.click(...(await place(p, PART)));
  await p.waitForTimeout(200);
  check('a click opens the part', (await p.innerText('#part-name')) === PART);
  const box = () => p.locator('#inspector').boundingBox();
  const inside = (b) => b.x >= 0 && b.y >= 0 && b.x + b.width <= 1600 && b.y + b.height <= 900;
  const b0 = await box();
  check('its window lies inside the view', inside(b0));
  const chart = await p.locator('#plot').boundingBox();
  await p.mouse.move(chart.x + chart.width * 0.5, chart.y + chart.height / 2);
  await p.waitForTimeout(150);
  check('pointing at the chart reads a day', /^Day (3[6-9]|4\d)$/.test(await p.innerText('#when')), `${await p.innerText('#when')}: ${await p.innerText('#series b')}`);
  await p.selectOption('#compare', { label: 'Symptomatic people' });
  await p.selectOption('#compare', { label: 'Asymptomatic people' });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/chart.png` });
  check('parts can be compared', (await p.locator('#series li').count()) === 3);
  await p.click('.x >> nth=0');
  check('and removed again', (await p.locator('#series li').count()) === 2);
  await p.focus('#plot');
  await p.keyboard.press('Home');
  await p.waitForTimeout(100);
  check('the chart can be read with the keyboard', (await p.innerText('#when')) === 'Day 1');

  for (const [edge, dx, dy] of [['w', -120, 0], ['n', 0, -80], ['nw', -30, -30], ['w', 60, 0]]) {
    const was = await box(), h = await p.locator(`[data-edge=${edge}]`).boundingBox(), from = [h.x + h.width / 2, h.y + h.height / 2];
    await drag(p, from, [from[0] + dx, from[1] + dy]);
    const is = await box();
    check(`the window resizes at ${edge}`, Math.abs(is.width - was.width + dx) < 2 && Math.abs(is.height - was.height + dy) < 2 && Math.abs(is.x + is.width - was.x - was.width) < 2);
  }
  const was = await box();
  await drag(p, [was.x + 150, was.y + 25], [was.x - 250, was.y - 60]);
  const moved = await box();
  check('the window moves by its title', Math.abs(moved.x - was.x + 400) < 2 && Math.abs(moved.width - was.width) < 2);
  await p.click('#grow');
  check('and can be large', (await box()).width > 1000 && inside(await box()));
  await p.screenshot({ path: `${out}/large-chart.png` });
  await p.click('#grow');
  check('and as before', Math.abs((await box()).width - moved.width) < 2);
  await p.click('.joined summary');
  await p.click('#gives .link');
  await p.waitForTimeout(1300);
  check('connections lead to other parts', (await selected(p)) !== PART, await selected(p));
  await p.fill('#find', PART);
  await p.waitForTimeout(1300);
  check('parts can be found by name', (await selected(p)) === PART);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(100);
  check('Esc closes the window', (await selected(p)) === null && (await p.isHidden('#inspector')));

  await p.click('#all');
  await p.waitForTimeout(1300);
  const from = await place(p, PART), to = [from[0] + 60, from[1] - 40];
  await drag(p, from, to);
  const now = await place(p, PART);
  check('a dragged part stays where it was put', Math.hypot(now[0] - to[0], now[1] - to[1]) < 1.5);
  await p.click('#lock');
  await p.waitForTimeout(1200);
  const later = await place(p, PART);
  check('an unlocked part finds its own place', Math.hypot(now[0] - later[0], now[1] - later[1]) > 5);
  await p.click('#tab-look');
  await p.click('#tidy');
  await p.waitForTimeout(1200);
  const home = await place(p, PART);
  check('Put parts back does so', Math.hypot(home[0] - from[0], home[1] - from[1]) < 60 && (await net(p, "n.dots.filter((d) => d.kind !== 'connector').every((d) => d.locked)")));
  let rest = false;
  for (let i = 0; i < 30 && !rest; i++) {
    await p.waitForTimeout(200);
    rest = await net(p, 'n.settled');
  }
  check('the network comes to rest', rest);

  await p.keyboard.press('Escape');
  await p.click('#full');
  await p.waitForFunction(() => document.fullscreenElement);
  await p.waitForTimeout(500);
  const before = await camera(p);
  await p.mouse.move(800, 300);
  for (let i = 0; i < 3; i++) await p.mouse.wheel(0, -100);
  await p.waitForTimeout(900);
  check('in full screen the wheel alone zooms', (await camera(p)).size < before.size * 0.95);
  await p.click('#full');
  await p.waitForFunction(() => !document.fullscreenElement);

  await p.click('#down');
  await p.waitForTimeout(1200);
  check('How it works goes down the page', (await p.evaluate(() => scrollY)) > 500);
  await p.locator('#whole').scrollIntoViewIfNeeded();
  await p.click('[data-area=infect]');
  await p.screenshot({ path: `${out}/page.png`, fullPage: true });
  await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await p.waitForTimeout(300);
  const paused = await net(p, 'n.ticks');
  await p.waitForTimeout(400);
  check('it rests while out of sight', (await net(p, 'n.ticks')) === paused);
  await p.click('#reset');
  for (let i = 0; i < 30; i++) await p.click('#week');
  const people = await p.$$eval('#small .num', (all) => all.map((e) => Number(e.textContent)));
  check('the small machine keeps its thousand people', people.reduce((a, b) => a + b) === 1000, people.join(', '));
  check('and says what happened', /^The sensor counts \d+ infectious\.$/.test(await p.innerText('#small-steps li')));
  check('looking: no errors', !errors.length, errors.join(' | '));
  await context.close();
}

async function phone(name, width, height) {
  const { page: p, context, errors } = await open({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await p.screenshot({ path: `${out}/${name}.png` });
  check(`${name}: nothing sticks out sideways`, (await p.evaluate(() => document.documentElement.scrollWidth)) <= width);
  const cut = await p.evaluate(() => [...document.querySelectorAll('.dock button:not(#fold), .tools > *')].filter((e) => e.offsetWidth && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0)).map((e) => e.id));
  check(`${name}: no button is cut off`, !cut.length, cut.join());
  await p.tap('#multi');
  await p.waitForTimeout(1100);
  check(`${name}: runs`, (await p.innerText('#day-count')) === '7');
  const touch = await context.newCDPSession(p), size = (await camera(p)).size, mid = height * 0.4, x0 = width * 0.6;
  const send = (type, ...points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await send('touchStart', [x0 - 30, mid], [x0 + 30, mid]);
  for (let i = 1; i <= 6; i++) await send('touchMove', [x0 - 30 - i * 5, mid], [x0 + 30 + i * 5, mid]);
  await send('touchEnd');
  check(`${name}: two fingers zoom`, Math.abs((await camera(p)).size / size - 0.5) < 0.03);
  await p.tap('#all');
  await p.waitForTimeout(1300);
  await p.touchscreen.tap(...(await place(p, 'Recovered people')));
  await p.waitForTimeout(200);
  check(`${name}: a tap opens a part`, (await selected(p)) === 'Recovered people', await selected(p));
  const box = await p.locator('#inspector').boundingBox();
  check(`${name}: its window fits`, box && box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
  const spill = await p.evaluate(() => { const box = document.querySelector('#inspector').getBoundingClientRect(); return [...document.querySelectorAll('#inspector > :not(i)')].filter((e) => e.offsetHeight && e.getBoundingClientRect().bottom > box.bottom).map((e) => e.id || e.className); });
  check(`${name}: nothing spills out of it`, !spill.length, spill.join());
  const a = await place(p, 'Recovered people'), b = [a[0] - 25, a[1] - 30];
  await send('touchStart', a);
  await send('touchMove', [a[0] - 12, a[1] - 15]);
  await send('touchMove', b);
  await send('touchEnd');
  const moved = await place(p, 'Recovered people');
  check(`${name}: a finger moves the selected part`, Math.hypot(moved[0] - b[0], moved[1] - b[1]) < 2);
  await p.waitForTimeout(100);
  await p.screenshot({ path: `${out}/${name}-chart.png` });
  if (await p.isVisible('#show')) await p.tap('#show');
  await p.tap('#tab-model');
  await p.screenshot({ path: `${out}/${name}-panel.png` });
  check(`${name}: no errors`, !errors.length, errors.join(' | '));
  await context.close();
}

const results = await Promise.allSettled([running(), looking(), phone('phone', 390, 844), phone('phone-on-its-side', 844, 390), phone('tablet', 820, 1180)]);
for (const r of results) if (r.status === 'rejected') check('ran to the end', false, r.reason.message);
await browser.close();
await server?.close();
console.log(failed ? `${failed} failed` : 'All good.');
process.exit(failed ? 1 : 0);
