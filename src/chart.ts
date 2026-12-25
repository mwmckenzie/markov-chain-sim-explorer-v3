// The chart of one part: its number on every day so far. Drawn on a field of 900 by 600, like the panel in Unity.
const LEFT = 104, RIGHT = 831, TOP = 91, BOTTOM = 540, PARTS = 9;

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, useGrouping: false });
const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });

export function drawChart(canvas: HTMLCanvasElement, name: string, history: readonly number[], pointer: number | null) {
  const g = canvas.getContext('2d')!, dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (!w || !h) return;
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const s = w / 900, px = 1 / s;
  g.setTransform(s, 0, 0, s, 0, 0);
  g.clearRect(0, 0, 900, 600);
  // Small panels get larger letters.
  const size = Math.max(22, Math.min(30, 11 * dpr * px));
  g.font = `${size}px Arimo, sans-serif`;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const middle = (LEFT + RIGHT) / 2;
  if (!history.length) {
    g.fillText(name, middle, 572, 780);
    g.fillText('Run a day to see its numbers here.', middle, (TOP + BOTTOM) / 2);
    return;
  }

  const days = history.length;
  let low = Infinity, high = -Infinity;
  for (const v of history) {
    if (v < low) low = v;
    if (v > high) high = v;
  }
  const flat = high === low;
  if (flat) high = low + (Math.abs(low) || 1);
  const x = (day: number) => (days === 1 ? LEFT : LEFT + ((day - 1) / (days - 1)) * (RIGHT - LEFT));
  const y = (v: number) => BOTTOM - ((v - low) / (high - low)) * (BOTTOM - TOP);
  const number = high - low >= 20 ? whole : fine;

  const area = new Path2D(), line = new Path2D();
  area.moveTo(LEFT, BOTTOM);
  history.forEach((v, i) => {
    area.lineTo(x(i + 1), y(v));
    line.lineTo(x(i + 1), y(v));
  });
  area.lineTo(x(days), BOTTOM);
  const fill = g.createLinearGradient(0, TOP, 0, BOTTOM);
  fill.addColorStop(0, '#1c58a8');
  fill.addColorStop(1, '#25247e');

  g.lineWidth = Math.max(2, px);
  for (let i = 0; i <= PARTS; i++) {
    const v = low + ((high - low) * i) / PARTS;
    g.strokeStyle = i ? '#4c9a1f' : '#a99ad8';
    g.beginPath();
    g.moveTo(LEFT, y(v));
    g.lineTo(RIGHT, y(v));
    g.stroke();
    if (flat && i) continue;
    g.textAlign = 'right';
    g.fillText(number.format(v), LEFT - 8, y(v), LEFT - 12);
  }
  g.fillStyle = fill;
  g.globalAlpha = 0.85;
  g.fill(area);
  g.globalAlpha = 1;
  g.strokeStyle = '#19d8ec';
  g.lineWidth = Math.max(3, 1.5 * px);
  g.lineJoin = 'round';
  g.stroke(line);
  if (days <= 150) {
    g.fillStyle = '#d5f6fa';
    history.forEach((v, i) => g.fillRect(x(i + 1) - 3, y(v) - 3, 6, 6));
  }

  g.fillStyle = '#fff';
  g.textAlign = 'center';
  const labels = Math.min(PARTS, days - 1);
  for (let i = 0; i <= labels; i++) {
    const day = labels ? Math.round(1 + ((days - 1) * i) / labels) : 1;
    g.fillText(String(day), x(day), TOP - 15);
  }

  let text = name;
  if (pointer !== null) {
    const day = Math.max(1, Math.min(days, Math.round(1 + (((pointer * 900 - LEFT) / (RIGHT - LEFT)) * (days - 1) || 0))));
    const v = history[day - 1]!;
    text = `Day ${day}: ${Number.isInteger(v) ? v.toLocaleString('en-US') : fine.format(v)}`;
    g.strokeStyle = '#fff';
    g.lineWidth = px;
    g.beginPath();
    g.moveTo(x(day), TOP);
    g.lineTo(x(day), BOTTOM);
    g.stroke();
    g.beginPath();
    g.arc(x(day), y(v), 7, 0, 2 * Math.PI);
    g.fill();
  }
  g.fillText(text, middle, 572, 780);
}
