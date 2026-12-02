// The race itself: countdown lights, laps, timing and the finish.
// A lap counts when a car crosses the start line moving forward, having
// covered most of the lap first — so cutting the line backwards or sitting
// on it can never cheat a lap.

import { track, wrapDistance } from './track.js';

export const TOTAL_LAPS = 3;

export function makeRace() {
  return {
    state: 'title',        // title | countdown | racing | finished
    countdownT: 0,         // seconds left on the lights
    countdownShown: 3,
    raceTime: 0,
    results: null,         // ordered finishers once the race ends
    lastTickSecond: -1,
  };
}

export function startCountdown(race) {
  race.state = 'countdown';
  race.countdownT = 3.2;
  race.countdownShown = 3;
  race.raceTime = 0;
  race.results = null;
  race.lastTickSecond = -1;
}

// Advance the race clock and the countdown. Returns 'go' on the frame the
// lights turn green, 'tick' on each new light, or null.
export function stepRaceClock(race, dt) {
  if (race.state !== 'countdown') return null;
  race.countdownT -= dt;
  const shown = Math.max(0, Math.ceil(race.countdownT - 0.2));
  let event = null;
  if (shown !== race.countdownShown) {
    race.countdownShown = shown;
    event = 'tick';
  }
  if (race.countdownT <= 0) {
    race.state = 'racing';
    race.raceTime = 0;
    return 'go';
  }
  return event;
}

// Did this car cross the line this step? `prev` and `now` are distances
// along the lap before and after the step.
export function crossedLine(prev, now) {
  const L = track.totalLength;
  // A real crossing wraps from near the end of the lap to near the start.
  return prev > L * 0.75 && now < L * 0.25;
}

export function noteLap(car, now) {
  const lapTime = now - car.lapStart;
  car.lapTimes.push(lapTime);
  if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
  car.lapStart = now;
  car.lap += 1;
}

// Order the field by total race distance: laps completed, then distance
// along the current lap. Finished cars keep their finish order.
export function raceOrder(cars) {
  const L = track.totalLength;
  const scored = cars.map((car) => {
    const done = car.finished ? Infinity : 0;
    const total = car.finished
      ? done - (car.finishTime || 0) / 100000
      : (car.lap - 1) * L + wrapDistance(car.progress);
    return { car, total };
  });
  scored.sort((a, b) => b.total - a.total);
  return scored.map((s) => s.car);
}

export function positionOf(cars, car) {
  return raceOrder(cars).indexOf(car) + 1;
}

// Check every car for a line crossing and close the race out when the
// player finishes. Returns a list of events for the main loop.
export function stepRace(race, cars, dt) {
  const events = [];
  if (race.state === 'racing') race.raceTime += dt;
  const L = track.totalLength;
  for (const car of cars) {
    if (car.finished) continue;
    if (race.state !== 'racing') continue;
    const prev = car.prevProgress ?? car.progress;
    // A lap only counts after the car has passed the halfway mark: without
    // this, the grid's first roll over the line would count as a whole lap,
    // because the cars start just behind it.
    if (prev < L * 0.5 && car.progress >= L * 0.5) car.passedHalf = true;
    if (crossedLine(prev, car.progress) && car.passedHalf) {
      car.passedHalf = false;
      noteLap(car, race.raceTime);
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = race.raceTime;
        events.push({ type: 'finish', car });
      } else {
        events.push({ type: 'lap', car });
      }
    }
    car.prevProgress = car.progress;
  }
  const player = cars.find((c) => c.isPlayer);
  if (player && player.finished && race.state === 'racing') {
    race.state = 'finished';
    race.results = raceOrder(cars).map((car, i) => ({
      place: i + 1,
      number: car.number,
      color: car.color,
      name: car.isPlayer ? 'Kamu' : car.name,
      time: car.finishTime,
      bestLap: car.bestLap,
      isPlayer: car.isPlayer,
    }));
    events.push({ type: 'raceOver' });
  }
  return events;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}
