// The heads-up display: everything the driver needs, kept off the road.
// DOM panels for the numbers (lap, speed, time, position) and a small
// canvas minimap that shows the whole circuit and every car on it.

import { track } from './track.js';
import { formatTime, TOTAL_LAPS } from './race.js';

let els = null;
let miniCtx = null;
let lastLapText = '';
let lastSpeedText = '';

export function initHud() {
  els = {
    lap: document.getElementById('hud-lap'),
    speed: document.getElementById('hud-speed'),
    time: document.getElementById('hud-time'),
    best: document.getElementById('hud-best'),
    pos: document.getElementById('hud-pos'),
    message: document.getElementById('hud-message'),
    countdown: document.getElementById('hud-countdown'),
  };
  const mini = document.getElementById('hud-minimap');
  miniCtx = mini.getContext('2d');
}

export function showMessage(text, ms) {
  if (!els) return;
  els.message.textContent = text;
  els.message.classList.add('show');
  if (ms) {
    setTimeout(() => {
      if (els.message.textContent === text) els.message.classList.remove('show');
    }, ms);
  }
}

export function hideMessage() {
  if (els) els.message.classList.remove('show');
}

// The three start lights plus GO, drawn as big dots above the road.
export function showCountdown(count, go) {
  if (!els) return;
  const box = els.countdown;
  if (go) {
    box.innerHTML = '<span class="light go">GO!</span>';
    box.classList.add('show');
    setTimeout(() => box.classList.remove('show'), 900);
    return;
  }
  if (count <= 0) { box.classList.remove('show'); return; }
  let dots = '';
  for (let i = 1; i <= 3; i++) {
    dots += `<span class="light ${i <= count ? 'on' : ''}">${i}</span>`;
  }
  box.innerHTML = dots;
  box.classList.add('show');
}

export function hideCountdown() {
  if (els) els.countdown.classList.remove('show');
}

export function updateHud(player, cars, raceTime) {
  if (!els) return;
  const lapText = `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
  if (lapText !== lastLapText) {
    els.lap.textContent = lapText;
    lastLapText = lapText;
  }
  const kmh = Math.round(Math.abs(player.speed) * 0.45);
  const speedText = String(kmh);
  if (speedText !== lastSpeedText) {
    els.speed.textContent = speedText;
    lastSpeedText = speedText;
  }
  els.time.textContent = formatTime(raceTime);
  els.best.textContent = player.bestLap === null
    ? 'BEST --:--.---'
    : `BEST ${formatTime(player.bestLap)}`;
  const order = [...cars].sort((a, b) => raceTotal(b) - raceTotal(a));
  const pos = order.indexOf(player) + 1;
  els.pos.textContent = `P${pos}/6`;
  drawMinimap(cars, player);
}

function raceTotal(car) {
  const L = track.totalLength;
  if (car.finished) return 1e9 - (car.finishTime || 0);
  return (car.lap - 1) * L + ((car.progress % L) + L) % L;
}

function drawMinimap(cars, player) {
  const ctx = miniCtx;
  const W = 210;
  const H = 150;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(10,16,12,0.72)';
  ctx.beginPath();
  ctx.roundRect(0, 0, W, H, 10);
  ctx.fill();
  // Fit the whole circuit into the box with a margin.
  const xs = track.points.map((p) => p[0]);
  const ys = track.points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.min((W - 24) / (maxX - minX), (H - 24) / (maxY - minY));
  const ox = (W - (maxX - minX) * scale) / 2 - minX * scale;
  const oy = (H - (maxY - minY) * scale) / 2 - minY * scale;
  const px = (x) => x * scale + ox;
  const py = (y) => y * scale + oy;
  ctx.strokeStyle = '#dfe6df';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.points.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(px(x), py(y));
    else ctx.lineTo(px(x), py(y));
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.isPlayer ? '#ff5252' : car.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}
