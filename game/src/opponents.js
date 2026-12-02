// The rival field: five AI cars that chase the racing line.
// Each rival has its own colour, silhouette accent and pace, and a little
// rubber-banding so the pack stays close for the whole race instead of
// stringing out after the first corner.

import { nearestOnTrack, pointAtDistance, TRACK_HALF_WIDTH, track, wrapDistance } from './track.js';
import { CAR_LENGTH, drawCar } from './car.js';

const RIVALS = [
  { color: '#2b6fd6', accent: '#ffd23e', number: 7,  pace: 0.985, lane: -30, name: 'Biru' },
  { color: '#e8b23a', accent: '#222222', number: 12, pace: 0.965, lane: 24,  name: 'Kuning' },
  { color: '#3aa655', accent: '#ffffff', number: 23, pace: 0.945, lane: -12, name: 'Hijau' },
  { color: '#8a4fd0', accent: '#ffd23e', number: 31, pace: 0.925, lane: 32,  name: 'Ungu' },
  { color: '#e06a1f', accent: '#1d2733', number: 44, pace: 0.905, lane: 4,   name: 'Oranye' },
];

export function makeRivals() {
  return RIVALS.map((r) => ({
    x: 0, y: 0, angle: 0, vx: 0, vy: 0,
    speed: 0,
    color: r.color, accent: r.accent, number: r.number,
    isPlayer: false,
    progress: 0, lap: 1, lapTimes: [], bestLap: null,
    finished: false, finishTime: null,
    drifting: false, offTrack: false, steerVisual: 0, passedHalf: false,
    pace: r.pace, lane: r.lane, name: r.name,
    // How far ahead of itself the rival looks when steering.
    lookAhead: 150,
  }));
}

function angleDifference(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// One AI step. `playerProgress` lets the rival pace itself against the
// player so the field never runs away or falls hopelessly behind.
export function stepRival(car, dt, playerProgress) {
  const near = nearestOnTrack(car.x, car.y);
  car.progress = near.distance;
  car.offTrack = near.off > TRACK_HALF_WIDTH - 6;

  // Rubber-band: a rival far behind the player gains a little pace,
  // one far ahead eases off, so the pack stays in sight of each other.
  const gap = wrapDistance(playerProgress - car.progress);
  const behind = gap < track.totalLength / 2 ? gap : gap - track.totalLength;
  let pace = car.pace;
  if (behind > 500) pace += 0.03;
  else if (behind < -500) pace -= 0.03;

  // Target speed: slower through tight bends, flat-out on the straights.
  const ahead = pointAtDistance(car.progress + 260);
  const here = pointAtDistance(car.progress);
  const bend = Math.abs(angleDifference(ahead.angle, here.angle));
  const cornerSpeed = 640 - Math.min(280, bend * 420);
  const targetSpeed = Math.min(640 * pace, cornerSpeed);
  if (car.speed < targetSpeed) car.speed += 380 * dt;
  else car.speed -= 620 * dt;
  if (car.offTrack && car.speed > 300) car.speed -= 300 * dt;

  // Steer toward a point up the road, on the rival's own lane.
  const look = pointAtDistance(car.progress + car.lookAhead);
  const nx = Math.cos(look.angle + Math.PI / 2);
  const ny = Math.sin(look.angle + Math.PI / 2);
  const tx = look.x + nx * car.lane;
  const ty = look.y + ny * car.lane;
  const want = Math.atan2(ty - car.y, tx - car.x);
  const turn = angleDifference(want, car.angle);
  const maxTurn = 2.7 * dt;
  const applied = Math.max(-maxTurn, Math.min(maxTurn, turn));
  car.angle += applied;
  car.steerVisual += (Math.max(-1, Math.min(1, turn * 2)) - car.steerVisual) * Math.min(1, dt * 8);

  car.vx = Math.cos(car.angle) * car.speed;
  car.vy = Math.sin(car.angle) * car.speed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Keep rivals on the asphalt: nudge them back toward the centreline.
  const after = nearestOnTrack(car.x, car.y);
  if (after.off > TRACK_HALF_WIDTH + 10) {
    const p = pointAtDistance(after.distance);
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    car.x = p.x + (dx / len) * (TRACK_HALF_WIDTH + 8);
    car.y = p.y + (dy / len) * (TRACK_HALF_WIDTH + 8);
    car.speed *= 0.9;
  }
}

// Gentle separation so rivals do not drive through each other on the grid.
export function separateRivals(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CAR_LENGTH * 0.9;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
      }
    }
  }
}

export { drawCar };
