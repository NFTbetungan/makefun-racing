// Sound, synthesised live with WebAudio: no audio files, nothing to fetch.
// A low engine hum that rises with speed, a filtered noise burst for tyre
// skids, and short beeps for the countdown lights.

export function makeAudio() {
  const state = {
    ctx: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    skidGain: null,
    muted: false,
    started: false,
  };

  function ensure() {
    if (state.started) return true;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      const ctx = new Ctx();
      state.ctx = ctx;
      // Engine: two detuned sawtooth waves through a low-pass filter.
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.Q.value = 2;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      state.engineOsc = ctx.createOscillator();
      state.engineOsc.type = 'sawtooth';
      state.engineOsc.frequency.value = 55;
      state.engineOsc2 = ctx.createOscillator();
      state.engineOsc2.type = 'sawtooth';
      state.engineOsc2.frequency.value = 83;
      state.engineOsc.connect(filter);
      state.engineOsc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      state.engineOsc.start();
      state.engineOsc2.start();
      state.engineGain = gain;
      // Skid: looped white noise through a band-pass filter.
      const noiseLen = ctx.sampleRate;
      const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 900;
      band.Q.value = 0.8;
      const skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(skidGain);
      skidGain.connect(ctx.destination);
      noise.start();
      state.skidGain = skidGain;
      state.started = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  return {
    // Call from a user gesture (key press, click) — browsers need one.
    unlock() { ensure(); },
    setMuted(muted) {
      state.muted = muted;
      if (state.ctx) state.ctx.suspend?.();
      if (state.ctx && !muted) state.ctx.resume?.();
    },
    isMuted() { return state.muted; },
    update(speed, drifting, racing) {
      if (!state.started || state.muted || !state.ctx) return;
      const t = state.ctx.currentTime;
      const norm = Math.min(1, Math.abs(speed) / 640);
      const target = racing ? 0.05 + norm * 0.09 : 0.0;
      state.engineGain.gain.setTargetAtTime(target, t, 0.08);
      const freq = 52 + norm * 150;
      state.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
      state.engineOsc2.frequency.setTargetAtTime(freq * 1.5, t, 0.08);
      state.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.06);
    },
    beep(freq, seconds, when) {
      if (!ensure() || state.muted) return;
      const ctx = state.ctx;
      const t = ctx.currentTime + (when || 0);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    },
    countdownBeep(final) {
      this.beep(final ? 880 : 440, final ? 0.45 : 0.18);
    },
  };
}
