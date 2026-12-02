// Cendana Ring — the game loop, input and screens.
// Owns the canvas, the camera and the frame: reads the keyboard, steps the
// cars and the race, then paints the world, the tyre marks, the smoke and
// the speed you feel at full throttle. Also owns the staged screenshot
// scenes (?shot=…) and the title, pause and results screens.

import { track, drawTrack, TRACK_HALF_WIDTH } from './track.js';
import { makeCar, placeOnGrid, stepPlayerCar, drawCar, CAR_LENGTH } from './car.js';
import { makeRivals, stepRival, separateRivals } from './opponents.js';
import { makeRace, startCountdown, stepRaceClock, stepRace, raceOrder, positionOf, formatTime, TOTAL_LAPS } from './race.js';
import { initHud, updateHud, showMessage, hideMessage, showCountdown, hideCountdown } from './hud.js';
import { makeAudio } from './audio.js';
import { shotFromUrl, applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const VIEW_W = 1280;
const VIEW_H = 720;

const audio = makeAudio();

const game = {
  player: null,
  rivals: [],
  race: makeRace(),
  camera: { x: 0, y: 0, scale: 0.9 },
  skids: [],
  particles: [],
  keys: {},
  paused: false,
  shotScene: null,
  shotFrames: 0,
  finishOnNextFrame: false,
  muted: false,
};

// The player: red number 1, starting from the back of the grid so the race
// is a fight forward through the field.
game.player = makeCar({
  x: 0, y: 0, angle: 0,
  color: '#e5382f', accent: '#ffffff', number: 1, isPlayer: true,
});
game.rivals = makeRivals();

// For the playtest harness: the live state, readable from the console.
window.__game = game;

function resetGrid() {
  // Rivals take the front rows; the player starts last, so the race is a
  // fight forward through the field.
  game.rivals.forEach((car, i) => placeOnGrid(car, i, 64));
  placeOnGrid(game.player, 5, 64);
  const cars = [game.player, ...game.rivals];
  cars.forEach((car) => { car.lapStart = 0; car.prevProgress = car.progress; });
  game.skids.length = 0;
  game.particles.length = 0;
  game.camera.x = game.player.x;
  game.camera.y = game.player.y;
  document.getElementById('results').classList.remove('show');
  document.getElementById('title').classList.remove('show');
}

function beginRace() {
  resetGrid();
  startCountdown(game.race);
  hideCountdown();
  showCountdown(3);
  showMessage('Siap…', 0);
}

function restartRace() {
  beginRace();
}

// --- Input ----------------------------------------------------------------

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
};

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  audio.unlock();
  const action = KEYMAP[e.code];
  if (action) game.keys[action] = true;
  if (e.repeat) return;
  if (e.code === 'Enter') {
    if (game.race.state === 'title') beginRace();
    else if (game.race.state === 'finished') restartRace();
  }
  if (e.code === 'KeyR' && game.race.state !== 'title') restartRace();
  if (e.code === 'KeyP' && game.race.state === 'racing') {
    game.paused = !game.paused;
    if (game.paused) showMessage('Jeda — tekan P untuk lanjut', 0);
    else hideMessage();
  }
  if (e.code === 'KeyM') {
    game.muted = !game.muted;
    audio.setMuted(game.muted);
    showMessage(game.muted ? 'Suara mati (M untuk hidupkan)' : 'Suara hidup', 1200);
  }
});

window.addEventListener('keyup', (e) => {
  const action = KEYMAP[e.code];
  if (action) game.keys[action] = false;
});

// --- Smoke and tyre marks -------------------------------------------------

function addSkid(car) {
  const back = -CAR_LENGTH / 2 + 4;
  const nx = Math.cos(car.angle + Math.PI / 2);
  const ny = Math.sin(car.angle + Math.PI / 2);
  for (const side of [-1, 1]) {
    const x = car.x + Math.cos(car.angle) * back + nx * side * 9;
    const y = car.y + Math.sin(car.angle) * back + ny * side * 9;
    game.skids.push({
      x1: x, y1: y,
      x2: x - car.vx * 0.03, y2: y - car.vy * 0.03,
      life: 1,
    });
  }
  if (game.skids.length > 500) game.skids.splice(0, game.skids.length - 500);
}

function addSmoke(car) {
  if (Math.random() > 0.5) return;
  game.particles.push({
    x: car.x - Math.cos(car.angle) * 20 + (Math.random() - 0.5) * 14,
    y: car.y - Math.sin(car.angle) * 20 + (Math.random() - 0.5) * 14,
    r: 5 + Math.random() * 6,
    life: 1,
  });
}

function stepParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt * 1.4;
    p.r += dt * 22;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  for (const s of game.skids) s.life -= dt * 0.05;
  game.skids = game.skids.filter((s) => s.life > 0);
}

// --- Results screen --------------------------------------------------------

function showResults() {
  const race = game.race;
  const box = document.getElementById('results');
  const rows = race.results.map((r) => {
    // A rival that has not finished yet has no time — show a dash, not the
    // leader's clock, so the table never pretends six cars tied.
    const time = r.time === null || r.time === undefined
      ? '—'
      : formatTime(r.time);
    const best = r.bestLap === null ? '—' : formatTime(r.bestLap);
    return `<tr class="${r.isPlayer ? 'you' : ''}">
      <td>${r.place}</td>
      <td><span class="swatch" style="background:${r.color}"></span>${r.name}</td>
      <td>${time}</td><td>${best}</td>
    </tr>`;
  }).join('');
  const playerPlace = race.results.find((r) => r.isPlayer).place;
  box.innerHTML = `<h2>${playerPlace === 1 ? 'MENANG! 🏁' : `Finis P${playerPlace}`}</h2>
    <p class="sub">Cendana Ring — ${TOTAL_LAPS} lap &nbsp;•&nbsp; Tekan R untuk balapan lagi</p>
    <table><tr><th>Pos</th><th>Pembalap</th><th>Waktu</th><th>Lap terbaik</th></tr>${rows}</table>`;
  box.classList.add('show');
}

// --- The frame -------------------------------------------------------------

function step(dt) {
  const race = game.race;
  if (race.state === 'countdown') {
    const event = stepRaceClock(race, dt);
    if (event === 'tick') {
      showCountdown(race.countdownShown);
      audio.countdownBeep(false);
    } else if (event === 'go') {
      showCountdown(0, true);
      audio.countdownBeep(true);
      hideCountdown();
      hideMessage();
    }
  }
  if (race.state === 'racing' && !game.paused) {
    const events = stepPlayerCar(game.player, game.keys, dt, track);
    if (events.skid) addSkid(game.player);
    if (events.smoke) addSmoke(game.player);
    for (const rival of game.rivals) stepRival(rival, dt, game.player.progress);
    separateRivals([game.player, ...game.rivals]);
    const raceEvents = stepRace(race, [game.player, ...game.rivals], dt);
    for (const ev of raceEvents) {
      if (ev.type === 'lap' && ev.car.isPlayer) {
        showMessage(ev.car.lap <= TOTAL_LAPS ? `LAP ${ev.car.lap}` : 'LAP TERAKHIR!', 1400);
        audio.beep(660, 0.15);
      }
      if (ev.type === 'raceOver') {
        showResults();
        audio.beep(880, 0.4);
      }
    }
    stepParticles(dt);
    audio.update(game.player.speed, game.player.drifting, true);
  } else {
    audio.update(0, false, false);
  }
}

function draw() {
  const player = game.player;
  const speedFactor = Math.min(Math.abs(player.speed) / 640, 1);
  const targetScale = 0.92 - speedFactor * 0.16;
  game.camera.scale += (targetScale - game.camera.scale) * 0.06;
  game.camera.x += (player.x - game.camera.x) * 0.12;
  game.camera.y += (player.y - game.camera.y) * 0.12;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#4d8a3f';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const scale = game.camera.scale;
  ctx.setTransform(
    scale, 0, 0, scale,
    VIEW_W / 2 - game.camera.x * scale,
    VIEW_H / 2 - game.camera.y * scale,
  );
  const view = {
    x: game.camera.x - VIEW_W / 2 / scale - 40,
    y: game.camera.y - VIEW_H / 2 / scale - 40,
    w: VIEW_W / scale + 80,
    h: VIEW_H / scale + 80,
  };
  drawTrack(ctx, view);
  // Tyre marks.
  ctx.lineCap = 'round';
  for (const s of game.skids) {
    ctx.strokeStyle = `rgba(20,20,20,${0.5 * s.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  // Cars, furthest first so the player draws on top when overlapped.
  const cars = [...game.rivals, game.player].sort((a, b) => a.y - b.y);
  for (const car of cars) drawCar(ctx, car);
  // Smoke.
  for (const p of game.particles) {
    ctx.fillStyle = `rgba(220,220,220,${0.35 * p.life})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Speed lines at full throttle, drawn in screen space.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (speedFactor > 0.7 && game.race.state === 'racing') {
    ctx.strokeStyle = `rgba(255,255,255,${(speedFactor - 0.7) * 1.2})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const y = ((i * 137 + Math.floor(performance.now() / 16) * 7) % 720);
      const len = 30 + speedFactor * 70;
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(8 + len, y);
      ctx.moveTo(VIEW_W - 8, (y + 360) % 720);
      ctx.lineTo(VIEW_W - 8 - len, (y + 360) % 720);
      ctx.stroke();
    }
  }
}

let lastT = performance.now();
let frames = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (game.shotScene) {
    // Staged scenes are frozen: no input, no physics, just the picture.
    if (game.finishOnNextFrame) {
      game.finishOnNextFrame = false;
      forceFinishForShot();
    }
    draw();
    updateHud(game.player, [game.player, ...game.rivals], game.race.raceTime);
    if (game.shotScene === 'start') showCountdown(game.race.countdownShown);
    frames += 1;
    if (frames >= 3) window.__shotReady = true;
  } else {
    step(dt);
    draw();
    updateHud(game.player, [game.player, ...game.rivals], game.race.raceTime);
  }
  requestAnimationFrame(frame);
}

// The finish screenshot needs the results screen up: close the race out
// for the shot without running any physics.
function forceFinishForShot() {
  const player = game.player;
  player.finished = true;
  player.finishTime = game.race.raceTime;
  player.lapTimes.push(game.race.raceTime - player.lapStart);
  player.bestLap = Math.min(player.bestLap ?? Infinity, player.lapTimes[player.lapTimes.length - 1]);
  game.race.state = 'finished';
  game.race.results = raceOrder([player, ...game.rivals]).map((car, i) => ({
    place: i + 1,
    number: car.number,
    color: car.color,
    name: car.isPlayer ? 'Kamu' : car.name,
    time: car.finishTime ?? null,
    bestLap: car.bestLap,
    isPlayer: car.isPlayer,
  }));
  showResults();
}

// --- Boot ------------------------------------------------------------------

initHud();
resetGrid();
const shot = shotFromUrl();
if (shot) {
  game.shotScene = shot;
  applyShot(game, shot);
  document.getElementById('title').classList.remove('show');
  document.getElementById('hud').classList.add('show');
  updateHud(game.player, [game.player, ...game.rivals], game.race.raceTime);
} else {
  document.getElementById('title').classList.add('show');
  document.getElementById('hud').classList.add('show');
  updateHud(game.player, [game.player, ...game.rivals], 0);
}
requestAnimationFrame(frame);
