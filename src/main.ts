import '@fontsource/arimo/latin-400.css';
import '@fontsource/open-sans/latin-400.css';
import '@fontsource/roboto-condensed/latin-400.css';
import '@fontsource-variable/overpass/wght.css';
import './styles.css';
import { drawChart } from './chart';
import { legend } from './legend';
import { Machine } from './machine';
import { model } from './model';
import { Network, short } from './network';
import { overview } from './overview';
import { smallMachine } from './small';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), view = $('view'), canvas = $<HTMLCanvasElement>('network'), full = $('full'), hint = $('hint');
const day = $('day-count'), panel = $('chart'), plot = $<HTMLCanvasElement>('plot');
const machine = new Machine(model);
const network = new Network(canvas, model, machine);
Object.assign(canvas, { network }); // for the browser test
const dayNode = model.parts.findIndex((p) => p.label === 'Day Simulation');
const isFull = () => document.fullscreenElement === stage;

// ---- size of the panels, like CanvasScalarAdjuster ----

let grown = 0;
function layout() {
  const w = view.clientWidth;
  const base = Math.min(2, Math.max(0.45, (1.33 * w) / 4096));
  stage.style.setProperty('--s', String(Math.max(0.25, base + grown)));
  network.resize();
  chartDirty = true;
}
let chartDirty = true;
$('bigger').onclick = () => { grown = Math.min(1, grown + 0.1); layout(); };
$('smaller').onclick = () => { grown = Math.max(-0.2, grown - 0.1); layout(); };

// ---- panels ----

function toggle(button: HTMLElement, what: HTMLElement, open = what.hidden) {
  what.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
}
$('options').onclick = () => toggle($('options'), $('options-panel'));
const showLegend = $('show-legend');
function setLegend(open: boolean) {
  $('legend').hidden = !open;
  showLegend.hidden = open;
}
$('hide-legend').onclick = () => { setLegend(false); showLegend.focus({ preventScroll: true }); };
showLegend.onclick = () => { setLegend(true); $('hide-legend').focus({ preventScroll: true }); };
legend($('legend-shapes'));
setLegend(innerWidth >= 700 && innerHeight >= 440);

$('step').onclick = () => network.run(1);
$('multi').onclick = () => network.run(7);
$('all').onclick = () => network.showAll();

// ---- the chart, like ChartPositionController and LineGraphDataInitializer ----

let chartOpen = false, chartPart = -1, chartDays = -1, chartPointer: number | null = null;
function closeChart() {
  chartOpen = false;
}
$('close-chart').onclick = closeChart;
plot.onpointermove = (e) => { chartPointer = e.offsetX / plot.clientWidth; chartDirty = true; };
plot.onpointerleave = () => { chartPointer = null; chartDirty = true; };

function placeChart() {
  const part = network.selected;
  const open = chartOpen && part !== null;
  if (panel.hidden === open) panel.hidden = !open;
  if (!open) return;
  const s = Number(stage.style.getPropertyValue('--s'));
  const W = view.clientWidth, H = view.clientHeight, w = panel.offsetWidth, h = panel.offsetHeight;
  const d = network.dots[part]!, [x, y] = network.toScreen(d.x, d.y);
  // Up and to the right of the part, but never cut off as long as the part itself can be seen.
  const inX = Math.min(W, Math.max(0, x)), inY = Math.min(H, Math.max(0, y));
  let left = Math.max(8, Math.min(W - w - 8, inX + 43 * s)), top = Math.max(8, Math.min(H - h - 8, inY - 136 * s - h));
  if (top + h > inY - 40) {
    // No room above: beside the part, or below it.
    if (inX + 130 + w < W) left = inX + 130;
    else if (inX - 130 - w > 0) left = inX - 130 - w;
    else if (inY + 60 + h < H) top = inY + 60;
  }
  left += x - inX;
  top += y - inY;
  panel.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
  const history = machine.state[part]!.history;
  if (chartDirty || chartPart !== part || chartDays !== history.length) {
    drawChart(plot, model.parts[part]!.label, history, chartPointer);
    plot.setAttribute('aria-label', `${model.parts[part]!.label}: ${history.length} days, now ${short(history.at(-1) ?? 0)}`);
    chartPart = part;
    chartDays = history.length;
    chartDirty = false;
  }
}

function act(px: number, py: number) {
  const hit = network.hit(px, py);
  if (!hit) return;
  if (!hit.control) {
    if (network.selected !== hit.part) chartDirty = true;
    network.selected = hit.part;
  } else if (hit.control === 'close') network.selected = null;
  else if (hit.control === 'lock') network.toggleLock(hit.part);
  else {
    chartOpen = !chartOpen;
    chartDirty = true;
  }
}

// ---- mouse ----

const at = (e: { clientX: number; clientY: number }): [number, number] => {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
type Hold = { x: number; y: number; moved: boolean; part: number | null; offset: [number, number] };
let hold: Hold | null = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button === 1) return;
  hint.hidden = true;
  const [x, y] = at(e), hit = e.button === 0 ? network.hit(x, y) : null;
  const part = hit && !hit.control ? hit.part : null;
  const [wx, wy] = network.toWorld(x, y), d = part === null ? null : network.dots[part]!;
  hold = { x, y, moved: false, part, offset: d ? [d.x - wx, d.y - wy] : [0, 0] };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const [x, y] = at(e);
  if (!hold) {
    const hit = network.hit(x, y);
    network.hovered = hit && !hit.control ? hit.part : null;
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    return;
  }
  if (!hold.moved && Math.hypot(x - hold.x, y - hold.y) < 4) return;
  hold.moved = true;
  canvas.style.cursor = 'grabbing';
  if (hold.part !== null) {
    const [wx, wy] = network.toWorld(x, y);
    network.dragged = hold.part;
    network.moveTo(hold.part, wx + hold.offset[0], wy + hold.offset[1]);
  } else {
    network.pan(x - hold.x, y - hold.y);
    hold.x = x;
    hold.y = y;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch' || !hold) return;
  if (e.button === 0) {
    if (!hold.moved) act(hold.x, hold.y);
    else if (hold.part !== null) network.selected = hold.part;
  }
  release();
});
function release() {
  hold = null;
  network.dragged = null;
}
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', () => { network.hovered = null; });
view.addEventListener('contextmenu', (e) => e.preventDefault());

// The page scrolls with the wheel. Ctrl (or a pinch on a touchpad) zooms; in full screen the wheel alone does.
let turned = 0;
view.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey && !isFull()) return;
  e.preventDefault();
  hint.hidden = true;
  // A mouse sends one big number per notch, a touchpad many small ones.
  const amount = e.deltaMode ? e.deltaY * 40 : e.deltaY;
  if (Math.sign(amount) !== Math.sign(turned)) turned = 0;
  turned += amount;
  if (Math.abs(turned) < 40) return;
  network.zoomStep(turned > 0 ? 1 : -1);
  turned = 0;
}, { passive: false });

// ---- fingers: one scrolls the page (in full screen it moves the network) or drags the selected part, two move and zoom
// the network ----

let carried: number | null = null;
let fingers: { x: number; y: number; far: number } | null = null, tap: [number, number] | null = null;
const grip = (t: TouchList) => {
  const a = at(t[0]!), b = t[1] ? at(t[1]) : a;
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, far: Math.hypot(a[0] - b[0], a[1] - b[1]) };
};
canvas.addEventListener('touchstart', (e) => {
  hint.hidden = true;
  tap = e.touches.length === 1 ? at(e.touches[0]!) : null;
  const hit = tap && network.hit(...tap, 12);
  carried = hit && !hit.control && hit.part === network.selected ? hit.part : null;
  if (carried !== null) {
    e.preventDefault();
    return;
  }
  if (e.touches.length < 2 && !isFull()) return;
  if (e.touches.length > 1) e.preventDefault();
  fingers = grip(e.touches);
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  const [x, y] = at(e.touches[0]!);
  if (tap && Math.hypot(x - tap[0], y - tap[1]) > 10) tap = null;
  if (carried !== null) {
    e.preventDefault();
    if (tap) return;
    network.dragged = carried;
    network.moveTo(carried, ...network.toWorld(x, y));
    return;
  }
  if (!fingers) return;
  e.preventDefault();
  const now = grip(e.touches);
  if (e.touches.length > 1 && fingers.far > 0) network.pinch(now.x, now.y, now.far / fingers.far);
  network.pan(now.x - fingers.x, now.y - fingers.y);
  fingers = now;
}, { passive: false });
const lift = (e: TouchEvent) => {
  if (e.type === 'touchend' && tap && !e.touches.length) {
    e.preventDefault();
    act(...tap);
  }
  tap = carried = network.dragged = null;
  fingers = e.touches.length && fingers ? grip(e.touches) : null;
};
canvas.addEventListener('touchend', lift, { passive: false });
canvas.addEventListener('touchcancel', lift);

addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || isFull()) return;
  if (chartOpen && network.selected !== null) closeChart();
  else network.selected = null;
});

// ---- full screen ----

if (document.fullscreenEnabled) {
  full.hidden = false;
  full.onclick = () => (isFull() ? document.exitFullscreen() : stage.requestFullscreen()).catch(() => {});
  document.addEventListener('fullscreenchange', () => { full.textContent = isFull() ? 'Exit full screen' : 'Full screen'; });
}

// ---- running, only while the network can be seen ----

let last = 0, seen = true, shownDay = '';
function frame(now: number) {
  if (!seen) return;
  // Everything moves at the speed of 60 pictures a second, on any screen.
  let ticks = Math.min(6, Math.round(((now - last) / 1000) * 60 + late));
  late = Math.max(-1, Math.min(1, ((now - last) / 1000) * 60 + late - ticks));
  last = now;
  while (ticks-- > 0) network.tick();
  network.draw();
  const text = short(Math.trunc(machine.reading(dayNode)));
  if (text !== shownDay) day.textContent = shownDay = text;
  placeChart();
  requestAnimationFrame(frame);
}
let late = 0;
new IntersectionObserver(([entry]) => {
  const now = entry!.isIntersecting;
  if (now && !seen) {
    seen = true;
    last = performance.now();
    requestAnimationFrame(frame);
  } else seen = now;
}).observe(view);
new ResizeObserver(layout).observe(view);
layout();
requestAnimationFrame((now) => { last = now; frame(now); });

overview();
smallMachine();
