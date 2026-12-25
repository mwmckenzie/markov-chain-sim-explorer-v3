import '@fontsource-variable/overpass/wght.css';
import './styles.css';
import { Inspector } from './inspector';
import { Machine, drawEach } from './machine';
import { model } from './model';
import type { Kind } from './model';
import { Network, withSettings } from './network';
import type { Insets, Speed } from './network';
import { overview } from './overview';
import { dice } from './random';
import { icon, KINDS } from './shapes';
import { smallMachine } from './small';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const all = <T extends HTMLElement = HTMLElement>(what: string) => [...document.querySelectorAll<T>(what)];
const stage = $('stage'), view = $('view'), canvas = $<HTMLCanvasElement>('network'), full = $('full'), hint = $('hint');
const isFull = () => document.fullscreenElement === stage;

// ---- the model and its settings ----

const ORIGINAL = { spread: 1, exposed: 10 };
const settings = { ...ORIGINAL };
const RATES = model.parts.flatMap((p, i) => (p.kind === 'source' && p.label.endsWith('TransmissionRate') ? [i] : []));
let seed = 0;
function newMachine(): Machine {
  if (!seed || !$<HTMLInputElement>('repeat').checked) seed = 1 + Math.floor(Math.random() * 1e9);
  const machine = new Machine(withSettings(settings.exposed), drawEach(dice(seed)));
  for (const i of RATES) machine.state[i]!.pool = Math.fround(model.parts[i]!.pool! * settings.spread);
  return machine;
}
const network = new Network(canvas, model, newMachine());
Object.assign(canvas, { network }); // for the browser test

const play = $('play'), step = $<HTMLButtonElement>('step'), multi = $<HTMLButtonElement>('multi'), length = $<HTMLInputElement>('length');
function reset() {
  network.reset(newMachine());
  inspector.refresh();
  showSettings();
}
const start = (days: number) => {
  hint.hidden = true;
  network.run(days);
};
play.onclick = () => {
  hint.hidden = true;
  network.play(!network.playing);
};
step.onclick = () => start(1);
multi.onclick = () => start(stepDays);
$('reset-model').onclick = reset;

const LENGTHS = [2, 3, 5, 7, 10, 14, 21, 30, 60, 90, 120, 180, 365];
let stepDays = 7;
function setLength(days: number) {
  stepDays = Math.min(365, Math.max(2, Math.round(days) || 7));
  length.value = String(stepDays);
  multi.textContent = `${stepDays} days`;
  $<HTMLButtonElement>('less').disabled = stepDays <= 2;
  $<HTMLButtonElement>('longer').disabled = stepDays >= 365;
}
$('less').onclick = () => setLength(LENGTHS.findLast((d) => d < stepDays) ?? 2);
$('longer').onclick = () => setLength(LENGTHS.find((d) => d > stepDays) ?? 365);
length.onchange = () => setLength(length.valueAsNumber);
setLength(7);

const spread = $<HTMLInputElement>('spread'), exposed = $<HTMLInputElement>('exposed');
function showSettings() {
  spread.value = String(settings.spread);
  exposed.value = String(settings.exposed);
  $('spread-now').textContent = `${settings.spread.toFixed(2).replace(/\.?0+$/, '')}×`;
  $('exposed-note').hidden = network.machine.day === 0;
  $<HTMLButtonElement>('original').disabled = settings.spread === ORIGINAL.spread && settings.exposed === ORIGINAL.exposed;
}
function setSpread(times: number) {
  settings.spread = times;
  for (const i of RATES) network.machine.state[i]!.pool = Math.fround(model.parts[i]!.pool! * settings.spread);
  showSettings();
}
spread.oninput = () => setSpread(spread.valueAsNumber);
function setExposed(people: number) {
  settings.exposed = Math.min(10000, Math.max(1, Math.round(people) || ORIGINAL.exposed));
  if (network.machine.day === 0 && !network.busy) reset();
  else showSettings();
}
exposed.onchange = () => setExposed(exposed.valueAsNumber);
$('original').onclick = () => {
  setSpread(ORIGINAL.spread);
  setExposed(ORIGINAL.exposed);
};
for (const b of all('[data-speed]')) {
  b.onclick = () => {
    network.speed = b.dataset.speed as Speed;
    for (const o of all('[data-speed]')) o.setAttribute('aria-pressed', String(o === b));
  };
}

$('csv').onclick = () => {
  const parts = model.parts.map((p, i) => [p, i] as const).filter(([p]) => p.kind !== 'connector' && !p.clock);
  const rows = [['Day', ...parts.map(([p]) => p.name)].join()];
  for (let d = 0; d < network.machine.day; d++) rows.push([d + 1, ...parts.map(([, i]) => network.machine.state[i]!.history[d] ?? '')].join());
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' }));
  a.download = `epidemic-${network.machine.day}-days.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// ---- the selected part ----

const inspector = new Inspector(network, view, () => ({ top: 70, bottom: dockSpace() }), (i) => {
  select(i);
  if (i !== null) network.goTo(i, free());
});
function select(i: number | null) {
  network.selected = i;
  inspector.show(i);
}

const names = new Map(model.parts.flatMap((p, i) => (p.kind === 'connector' ? [] : [[p.name.toLowerCase(), i] as const])));
$('names').append(...[...names.values()].map((i) => model.parts[i]!.name).sort().map((n) => new Option(n)));
const find = $<HTMLInputElement>('find');
function go(exact: boolean) {
  const text = find.value.trim().toLowerCase();
  const i = names.get(text) ?? (exact || !text ? undefined : [...names].find(([n]) => n.includes(text))?.[1]);
  if (i === undefined) return;
  find.value = '';
  select(i);
  if (view.clientWidth < 700) setPanel(false);
  network.goTo(i, free());
}
find.oninput = () => go(true);
find.onkeydown = (e) => e.key === 'Enter' && go(false);

// ---- panels ----

const panel = $('panel'), dock = $('dock');
/** the height that the controls take at the bottom */
const dockSpace = () => view.clientHeight - dock.offsetTop + 14;
/** What the panels leave free, with room for names at the right. */
function free(): Insets {
  const W = view.clientWidth, small = W < 700, beside = !small && !panel.hidden && panel.offsetWidth < W * 0.4;
  const right = small || !inspector.open || $('inspector').offsetLeft < W / 2 ? 0 : W - $('inspector').offsetLeft;
  return { top: 84, bottom: small && inspector.open ? view.clientHeight - $('inspector').offsetTop + 20 : dockSpace() + (hint.hidden ? 14 : 44), left: beside ? panel.offsetLeft + panel.offsetWidth + 36 : small ? 56 : 60, right: right ? right + 30 : small ? 62 : 130 };
}
function setPanel(open: boolean) {
  panel.hidden = !open;
  $('show').hidden = open;
}
$('hide').onclick = () => { setPanel(false); $('show').focus({ preventScroll: true }); };
$('show').onclick = () => { setPanel(true); $('hide').focus({ preventScroll: true }); };

const tabs = all('[role=tab]');
function openTab(tab: HTMLElement) {
  for (const t of tabs) {
    t.setAttribute('aria-selected', String(t === tab));
    t.tabIndex = t === tab ? 0 : -1;
    $(t.getAttribute('aria-controls')!).hidden = t !== tab;
  }
}
tabs.forEach((t, k) => {
  t.onclick = () => openTab(t);
  t.onkeydown = (e) => {
    const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!way) return;
    const next = tabs[(k + way + tabs.length) % tabs.length]!;
    openTab(next);
    next.focus();
  };
});

for (const [kind, name, what] of KINDS) {
  const li = document.createElement('li'), b = document.createElement('button');
  b.type = 'button';
  b.title = what;
  b.append(icon(kind), name);
  b.setAttribute('aria-pressed', 'false');
  b.onclick = () => {
    network.kind = network.kind === kind ? null : (kind as Kind);
    for (const o of all('#kinds button')) o.setAttribute('aria-pressed', String(o === b && network.kind !== null));
  };
  li.append(b);
  $('kinds').append(li);
}
for (const input of all<HTMLInputElement>('[data-option]')) {
  input.onchange = () => (network.options[input.dataset.option as keyof typeof network.options] = input.checked);
}
for (const b of all('[data-size]')) {
  b.onclick = () => {
    stage.style.setProperty('--ui', b.dataset.size!);
    for (const o of all('[data-size]')) o.setAttribute('aria-pressed', String(o === b));
    layout();
  };
}
$('tidy').onclick = () => { network.tidy(); network.showAll(free()); };
$('in').onclick = () => network.zoomStep(-1);
$('out').onclick = () => network.zoomStep(1);
$('all').onclick = () => network.showAll(free());

const fold = $('fold');
fold.onclick = () => {
  const open = dock.classList.toggle('folded');
  fold.setAttribute('aria-expanded', String(!open));
  fold.setAttribute('aria-label', open ? 'Show all controls' : 'Fold the controls away');
};

let touched = false; // once the view was moved, it is left alone
function layout() {
  network.resize();
  inspector.settle();
  if (!touched) network.showAll(free(), true);
}
for (const e of ['pointerdown', 'wheel', 'touchstart']) canvas.addEventListener(e, () => (touched = true), { passive: true });
setPanel(innerWidth >= 900 && innerHeight >= 600);

// ---- mouse ----

const at = (e: { clientX: number; clientY: number }): [number, number] => {
  const r = canvas.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
type Hold = { x: number; y: number; moved: boolean; part: number | null; offset: [number, number] };
let hold: Hold | null = null;
canvas.addEventListener('pointerdown', (e) => {
  (document.activeElement as HTMLElement | null)?.blur?.();
  if (e.pointerType === 'touch' || e.button === 1) return;
  hint.hidden = true;
  const [x, y] = at(e), part = e.button === 0 ? network.hit(x, y) : null;
  const [wx, wy] = network.toWorld(x, y), d = part === null ? null : network.dots[part]!;
  hold = { x, y, moved: false, part, offset: d ? [d.x - wx, d.y - wy] : [0, 0] };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const [x, y] = at(e);
  if (!hold) {
    network.hovered = network.hit(x, y);
    canvas.style.cursor = network.hovered === null ? 'grab' : 'pointer';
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
    if (hold.part !== null) select(hold.part);
    else if (!hold.moved) select(null);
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
  if (!e.ctrlKey && !e.metaKey && (!isFull() || e.target !== canvas)) return;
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
  carried = hit !== null && hit === network.selected ? hit : null;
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
    select(network.hit(...tap, 12));
  }
  tap = carried = network.dragged = null;
  fingers = e.touches.length && fingers ? grip(e.touches) : null;
};
canvas.addEventListener('touchend', lift, { passive: false });
canvas.addEventListener('touchcancel', lift);

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !isFull()) select(null);
});

// ---- full screen ----

if (document.fullscreenEnabled) {
  full.hidden = false;
  full.onclick = () => (isFull() ? document.exitFullscreen() : stage.requestFullscreen()).catch(() => {});
  document.addEventListener('fullscreenchange', () => {
    full.title = isFull() ? 'Leave full screen' : 'Full screen';
    full.setAttribute('aria-label', full.title);
  });
}

// ---- running, only while the network can be seen ----

let last = 0, late = 0, seen = true, shown = '';
function frame(now: number) {
  if (!seen) return;
  // Everything moves at the speed of 60 pictures a second, on any screen.
  let ticks = Math.min(6, Math.round(((now - last) / 1000) * 60 + late));
  late = Math.max(-1, Math.min(1, ((now - last) / 1000) * 60 + late - ticks));
  last = now;
  while (ticks-- > 0) network.tick();
  network.draw();
  inspector.tick();
  const { day } = network.machine, state = [day, network.playing, network.busy].join();
  if (state !== shown) {
    if (!shown.startsWith(`${day},`)) $('day-count').textContent = day.toLocaleString('en-US');
    shown = state;
    play.textContent = network.playing ? 'Pause' : 'Play';
    $('exposed-note').hidden = day === 0;
    $<HTMLButtonElement>('csv').disabled = day === 0;
  }
  requestAnimationFrame(frame);
}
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
