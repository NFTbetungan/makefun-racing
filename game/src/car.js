// The racing car: arcade physics with a drift you can see.
// A car keeps a heading and a velocity vector. Steering turns the heading;
// grip pulls the velocity back toward the heading. At high speed with hard
// steering the grip loosens, the tail steps out, and the tyres leave marks.

import { nearestOnTrack, pointAtDistance, TRACK_HALF_WIDTH, wrapDistance } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 22;

export function makeCar(opts) {
  return {
    x: opts.x, y: opts.y,
    angle: opts.angle,
    vx: 0, vy: 0,
    speed: 0,               // signed speed along the heading
    color: opts.color,
    accent: opts.accent || '#ffffff',
    number: opts.number || 1,
    isPlayer: !!opts.isPlayer,
    progress: opts.progress || 0, // distance along the lap, for positions
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    finished: false,
    finishTime: null,
    drifting: false,
    offTrack: false,
    steerVisual: 0,
    passedHalf: false, // set once the car passes the lap's halfway mark
  };
}

export function placeOnGrid(car, gridSlot, gridGap) {
  // Grid slots sit behind the start line, two abreast.
  const s = pointAtDistance(-30 - Math.floor(gridSlot / 2) * gridGap);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  car.x = s.x + nx * side * 26;
  car.y = s.y + ny * side * 26;
  car.angle = s.angle;
  car.vx = 0; car.vy = 0; car.speed = 0;
  car.progress = wrapDistance(-30 - Math.floor(gridSlot / 2) * gridGap);
  car.lap = 1;
  car.lapTimes = [];
  car.bestLap = null;
  car.finished = false;
  car.finishTime = null;
  car.passedHalf = false;
}

// One physics step for the player's car. `input` is {up, down, left, right}.
// Returns skid events for the main loop to draw (tyre marks and smoke).
export function stepPlayerCar(car, input, dt, track) {
  const MAX_SPEED = 640;
  const MAX_REVERSE = 190;
  const ACCEL = 460;
  const BRAKE = 780;
  const DRAG = 0.35;

  const near = nearestOnTrack(car.x, car.y);
  car.offTrack = near.off > TRACK_HALF_WIDTH - 6;
  car.progress = near.distance;

  const forward = car.speed >= 0 ? 1 : -1;
  if (input.up) car.speed += ACCEL * dt;
  if (input.down) {
    if (car.speed > 20) car.speed -= BRAKE * dt;
    else car.speed -= ACCEL * 0.55 * dt;
  }
  if (!input.up && !input.down) {
    // Gentle coast-down so the car never rolls forever.
    car.speed -= Math.sign(car.speed) * 60 * dt;
    if (Math.abs(car.speed) < 8) car.speed = 0;
  }
  car.speed -= car.speed * DRAG * dt;
  if (car.speed > MAX_SPEED) car.speed = MAX_SPEED;
  if (car.speed < -MAX_REVERSE) car.speed = -MAX_REVERSE;
  if (car.offTrack && car.speed > 260) {
    // Grass and gravel scrub speed hard.
    car.speed -= (car.speed - 260) * 1.6 * dt;
  }

  // Steering: sharper when slow, calmer flat-out, and dead when parked.
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speedFactor = Math.min(Math.abs(car.speed) / 260, 1);
  const turnRate = 2.9 * speedFactor * (1 - Math.min(Math.abs(car.speed), MAX_SPEED) / MAX_SPEED * 0.45);
  car.angle += steerInput * turnRate * forward * dt;
  car.steerVisual += (steerInput - car.steerVisual) * Math.min(1, dt * 10);

  // Drift: hard steering at speed breaks the rear loose.
  const wantDrift = Math.abs(steerInput) > 0 && Math.abs(car.speed) > 340;
  car.drifting = wantDrift;
  const grip = car.drifting ? 2.2 : 9.0;
  if (car.offTrack) car.drifting = false;

  // Velocity: part forward thrust, part the old slide, pulled together by grip.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const targetVx = fx * car.speed;
  const targetVy = fy * car.speed;
  const blend = Math.min(1, grip * dt);
  car.vx += (targetVx - car.vx) * blend;
  car.vy += (targetVy - car.vy) * blend;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // The wall: the track edge is a soft barrier that pushes the car back in.
  const after = nearestOnTrack(car.x, car.y);
  const limit = TRACK_HALF_WIDTH + 14;
  if (after.off > limit) {
    const p = pointAtDistance(after.distance);
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    car.x = p.x + (dx / len) * limit;
    car.y = p.y + (dy / len) * limit;
    // Kill the outward part of the velocity and lose some speed to the scrape.
    const nx = dx / len;
    const ny = dy / len;
    const outward = car.vx * nx + car.vy * ny;
    if (outward > 0) {
      car.vx -= nx * outward * 1.4;
      car.vy -= ny * outward * 1.4;
      car.speed *= 0.82;
    }
  }

  const events = { skid: false, smoke: false };
  if (car.drifting && Math.abs(car.speed) > 360) {
    events.skid = true;
    events.smoke = true;
  }
  return events;
}

// --- Paint ----------------------------------------------------------------

export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  // Wheels, front pair visibly turned.
  ctx.fillStyle = '#16181a';
  const steer = car.steerVisual * 0.35;
  drawWheel(ctx, 12, -CAR_WIDTH / 2 - 1, steer);
  drawWheel(ctx, 12, CAR_WIDTH / 2 - 1, steer);
  drawWheel(ctx, -13, -CAR_WIDTH / 2 - 1, 0);
  drawWheel(ctx, -13, CAR_WIDTH / 2 - 1, 0);
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  // Nose stripe and cockpit.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-2, -CAR_WIDTH / 2 + 2, 6, CAR_WIDTH - 4);
  ctx.fillStyle = '#1d2733';
  ctx.beginPath();
  ctx.roundRect(-6, -8, 16, 16, 4);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 2, 5, CAR_WIDTH + 4);
  // Number on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), 2, 0);
  ctx.restore();
}

function drawWheel(ctx, x, y, steer) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steer);
  ctx.fillRect(-6, -3, 12, 6);
  ctx.restore();
}
