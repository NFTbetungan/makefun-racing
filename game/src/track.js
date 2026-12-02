// Cendana Ring — the circuit itself: shape, measurements and paint.
// The track is a closed loop built from a Catmull-Rom spline through a
// handful of control points, sampled into a dense centreline. Everything
// else in the game (cars, laps, the minimap) measures against this line.

export const TRACK_HALF_WIDTH = 56;

// Control points of the loop, in world pixels. The shape is a fast bottom
// straight, a sweeping right-hander, a tight hairpin on the east side, an
// S-curve across the top and a downhill run back to the start line. The
// list starts mid-straight on purpose: the start line sits on the straight,
// so a car holding the throttle from the grid goes down the road, not into
// the wall on the bend that leads into it.
const CONTROL_POINTS = [
  [1300, 1350], [1750, 1290], [2120, 1140], [2260, 860],
  [2160, 540], [1860, 430], [1520, 500], [1260, 300],
  [960, 340], [660, 540], [450, 860], [420, 1110],
  [500, 1350], [900, 1390],
];

const SAMPLES_PER_SEGMENT = 48;

// Small deterministic random source so the scenery never changes between runs.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildCentreline() {
  const pts = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      const t = s / SAMPLES_PER_SEGMENT;
      pts.push([
        catmullRom(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom(p0[1], p1[1], p2[1], p3[1], t),
      ]);
    }
  }
  return pts;
}

// The single shared description of the circuit.
export const track = (() => {
  const points = buildCentreline();
  const count = points.length;
  const cumLen = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    cumLen[i + 1] = cumLen[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const totalLength = cumLen[count];
  return { points, count, cumLen, totalLength };
})();

export function wrapDistance(d) {
  const L = track.totalLength;
  return ((d % L) + L) % L;
}

// Centreline point and heading at a distance along the lap.
export function pointAtDistance(d) {
  d = wrapDistance(d);
  const { points, count, cumLen } = track;
  let lo = 0;
  let hi = count;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumLen[mid] <= d) lo = mid; else hi = mid;
  }
  const a = points[lo];
  const b = points[(lo + 1) % count];
  const seg = cumLen[lo + 1] - cumLen[lo] || 1;
  const f = (d - cumLen[lo]) / seg;
  const x = a[0] + (b[0] - a[0]) * f;
  const y = a[1] + (b[1] - a[1]) * f;
  return { x, y, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// Closest centreline sample to a world point, plus how far off the line it is.
export function nearestOnTrack(x, y) {
  const { points, count, cumLen } = track;
  let best = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < count; i++) {
    const dx = points[i][0] - x;
    const dy = points[i][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  return { distance: cumLen[best], off: Math.sqrt(bestD2), index: best };
}

// Scenery placed once, deterministically, away from the asphalt.
function scatterScenery() {
  const rng = mulberry32(20261203);
  const trees = [];
  const bushes = [];
  for (let i = 0; i < 260; i++) {
    const x = 120 + rng() * 2320;
    const y = 80 + rng() * 1480;
    const near = nearestOnTrack(x, y);
    if (near.off < TRACK_HALF_WIDTH + 42) continue;
    if (rng() < 0.62) trees.push([x, y, 13 + rng() * 12]);
    else bushes.push([x, y, 6 + rng() * 7]);
  }
  return { trees, bushes };
}

export const scenery = scatterScenery();

// --- Paint ---------------------------------------------------------------

function strokePolyline(ctx, pts, width, color, dash) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

// Offset the centreline sideways to draw a kerb edge.
function offsetLine(side) {
  const { points, count } = track;
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = points[(i - 1 + count) % count];
    const b = points[(i + 1) % count];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    out.push([
      points[i][0] + -dy * side * (TRACK_HALF_WIDTH + 4),
      points[i][1] + dx * side * (TRACK_HALF_WIDTH + 4),
    ]);
  }
  return out;
}

const kerbLeft = offsetLine(-1);
const kerbRight = offsetLine(1);

export function drawTrack(ctx, view) {
  const { points } = track;
  // Grass.
  ctx.fillStyle = '#4d8a3f';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  // Mown stripes for a little texture.
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = Math.floor(view.y / 140) * 140; y < view.y + view.h; y += 280) {
    ctx.fillRect(view.x, y, view.w, 140);
  }
  // Runoff gravel outside the kerbs.
  strokePolyline(ctx, points, TRACK_HALF_WIDTH * 2 + 26, '#b9a06a');
  // Asphalt.
  strokePolyline(ctx, points, TRACK_HALF_WIDTH * 2, '#3b3e44');
  strokePolyline(ctx, points, TRACK_HALF_WIDTH * 2 - 10, '#41454c');
  // Kerbs: alternating red and white dashes on both edges.
  for (const edge of [kerbLeft, kerbRight]) {
    strokePolyline(ctx, edge, 8, '#d23b2e', [26, 26]);
    ctx.save();
    ctx.setLineDash([26, 26]);
    ctx.lineDashOffset = 26;
    strokePolyline(ctx, edge, 8, '#f2ede2');
    ctx.restore();
  }
  // Centre dashes.
  strokePolyline(ctx, points, 3, 'rgba(240,240,230,0.55)', [30, 44]);
  // Bushes and trees.
  for (const [x, y, r] of scenery.bushes) {
    ctx.fillStyle = '#3c7a33';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  for (const [x, y, r] of scenery.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2f6b2a';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f8a35';
    ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  drawGrandstand(ctx);
  drawStartLine(ctx);
}

function drawGrandstand(ctx) {
  // A small stand beside the start straight, south of the line.
  const s = pointAtDistance(0);
  ctx.save();
  ctx.translate(s.x, s.y + TRACK_HALF_WIDTH + 64);
  ctx.rotate(s.angle);
  ctx.fillStyle = '#7a828c';
  ctx.fillRect(-150, -14, 300, 28);
  ctx.fillStyle = '#5d646d';
  for (let i = 0; i < 5; i++) ctx.fillRect(-140 + i * 58, -10, 48, 20);
  ctx.fillStyle = '#e8b23a';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CENDANA RING', 0, 4);
  ctx.restore();
}

function drawStartLine(ctx) {
  // Checkered band across the asphalt at distance zero.
  const s = pointAtDistance(0);
  const cell = 9;
  const rows = 2;
  const cols = Math.floor((TRACK_HALF_WIDTH * 2) / cell);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f2e8' : '#1c1c1c';
      ctx.fillRect(
        -rows * cell / 2 + r * cell,
        -TRACK_HALF_WIDTH + c * cell,
        cell, cell,
      );
    }
  }
  ctx.restore();
}
