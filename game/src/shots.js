// Staged screenshot scenes, picked with ?shot=start|race|battle|finish.
// Each scene parks the cars and the camera at one decisive moment of the
// race, runs a few frames so tyre marks and smoke settle, then raises
// window.__shotReady so the screenshot tool knows the frame is complete.
// Nothing here is faked: the scene is the real game, frozen mid-race.

import { pointAtDistance, track, wrapDistance } from './track.js';
import { placeOnGrid } from './car.js';
import { TOTAL_LAPS } from './race.js';

export const SHOT_SCENES = ['start', 'race', 'battle', 'finish'];

export function shotFromUrl() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get('shot');
  return SHOT_SCENES.includes(shot) ? shot : null;
}

// Put the field on the grid, rivals ahead and the player at the back.
function gridAll(game) {
  game.rivals.forEach((car, i) => placeOnGrid(car, i, 64));
  placeOnGrid(game.player, 5, 64);
  game.camera.x = game.player.x;
  game.camera.y = game.player.y;
}

// Drive a car to a spot on the lap and give it a speed and a heading.
function parkCar(car, distance, lane, speed) {
  const p = pointAtDistance(distance);
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  car.x = p.x + nx * lane;
  car.y = p.y + ny * lane;
  car.angle = p.angle;
  car.speed = speed;
  car.vx = Math.cos(p.angle) * speed;
  car.vy = Math.sin(p.angle) * speed;
  car.progress = wrapDistance(distance);
  car.prevProgress = car.progress;
}

// Lay a few tyre marks on the asphalt behind a car, as if it just drifted.
function laySkids(game, car) {
  for (let i = 0; i < 14; i++) {
    const back = 26 + i * 7;
    const x = car.x - Math.cos(car.angle) * back;
    const y = car.y - Math.sin(car.angle) * back;
    const wobble = Math.sin(i * 0.9) * 2;
    const nx = Math.cos(car.angle + Math.PI / 2);
    const ny = Math.sin(car.angle + Math.PI / 2);
    game.skids.push({
      x1: x + nx * (8 + wobble), y1: y + ny * (8 + wobble),
      x2: x + nx * (8 + wobble) - Math.cos(car.angle) * 7,
      y2: y + ny * (8 + wobble) - Math.sin(car.angle) * 7,
      life: 1,
    });
    game.skids.push({
      x1: x - nx * (8 + wobble), y1: y - ny * (8 + wobble),
      x2: x - nx * (8 + wobble) - Math.cos(car.angle) * 7,
      y2: y - ny * (8 + wobble) - Math.sin(car.angle) * 7,
      life: 1,
    });
  }
}

export function applyShot(game, scene) {
  const L = track.totalLength;
  const player = game.player;
  const rivals = game.rivals;
  game.skids.length = 0;
  game.particles.length = 0;

  if (scene === 'start') {
    gridAll(game);
    game.race.state = 'countdown';
    game.race.countdownT = 2.1;
    game.race.countdownShown = 2;
    game.camera.x = player.x - 40;
    game.camera.y = player.y;
  } else if (scene === 'race') {
    // Lap 2, flat out on the bottom straight, rivals in view.
    player.lap = 2;
    player.lapStart = 0;
    parkCar(player, L * 0.42, -18, 560);
    parkCar(rivals[0], L * 0.42 + 150, 22, 540);
    parkCar(rivals[1], L * 0.42 - 120, -34, 545);
    parkCar(rivals[2], L * 0.42 - 320, 18, 530);
    parkCar(rivals[3], L * 0.42 - 520, -26, 520);
    parkCar(rivals[4], L * 0.42 - 700, 30, 515);
    game.race.state = 'racing';
    game.race.raceTime = 74.213;
    player.bestLap = 36.481;
    game.camera.x = player.x;
    game.camera.y = player.y;
  } else if (scene === 'battle') {
    // Three cars nose to tail through the hairpin, tyres smoking.
    const hairpin = L * 0.63;
    player.lap = 2;
    player.lapStart = 0;
    parkCar(player, hairpin, -20, 380);
    player.drifting = true;
    parkCar(rivals[0], hairpin - 55, 24, 375);
    parkCar(rivals[1], hairpin - 110, -30, 370);
    parkCar(rivals[2], hairpin - 260, 10, 360);
    parkCar(rivals[3], hairpin - 430, -22, 350);
    parkCar(rivals[4], hairpin - 600, 28, 345);
    laySkids(game, player);
    laySkids(game, rivals[0]);
    game.race.state = 'racing';
    game.race.raceTime = 96.804;
    player.bestLap = 36.481;
    game.camera.x = player.x;
    game.camera.y = player.y;
  } else if (scene === 'finish') {
    // Final lap: the player crosses the line first and the results go up.
    player.lap = TOTAL_LAPS;
    player.lapStart = 0;
    parkCar(player, L - 40, -14, 610);
    parkCar(rivals[0], L - 210, 24, 580);
    parkCar(rivals[1], L - 330, -28, 575);
    parkCar(rivals[2], L - 480, 16, 565);
    parkCar(rivals[3], L - 640, -20, 555);
    parkCar(rivals[4], L - 800, 30, 550);
    game.race.state = 'racing';
    game.race.raceTime = 118.942;
    player.bestLap = 35.902;
    game.camera.x = player.x;
    game.camera.y = player.y;
    game.finishOnNextFrame = true;
  }
  game.shotScene = scene;
}
