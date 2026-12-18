/**
 * Industrial Web Audio Synthesizer for VOLT-RUNNER
 * Generates all electric arcs, hums, alerts, and mechanical sounds procedurally.
 */
class IndustrialAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.humOsc = null;
    this.humGain = null;
    this.humFilter = null;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (!flag) {
      this.stopHum();
    }
  }

  startHum() {
    const ctx = this.ensureContext();
    if (!ctx || this.humOsc) return;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.value = 58;

    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 4;

    gain.gain.value = 0.0001;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    this.humOsc = osc;
    this.humFilter = filter;
    this.humGain = gain;
  }

  updateHum(dangerRatio) {
    if (!this.enabled || !this.ctx || !this.humOsc || !this.humGain || !this.humFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, dangerRatio));
    const targetVol = clamped > 0.48 ? 0.015 + (clamped - 0.48) * 0.14 : 0.006;
    const targetFreq = 56 + clamped * 115;
    const targetCutoff = 160 + clamped * 950;

    this.humGain.gain.setTargetAtTime(targetVol, now, 0.04);
    this.humOsc.frequency.setTargetAtTime(targetFreq, now, 0.04);
    this.humFilter.frequency.setTargetAtTime(targetCutoff, now, 0.04);
  }

  stopHum() {
    if (!this.ctx || !this.humOsc || !this.humGain) return;
    try {
      const now = this.ctx.currentTime;
      this.humGain.gain.setTargetAtTime(0.0001, now, 0.03);
      const osc = this.humOsc;
      setTimeout(() => {
        try { osc.stop(); osc.disconnect(); } catch (_) {}
      }, 90);
    } catch (_) {}
    this.humOsc = null;
    this.humGain = null;
    this.humFilter = null;
  }

  playEngage() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Mechanical lock clunk + rising synth charge
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(160, now);
    osc1.frequency.exponentialRampToValueAtTime(620, now + 0.16);
    g1.gain.setValueAtTime(0.16, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc1.connect(g1).connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.2);

    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(880, now + 0.08);
    g2.gain.setValueAtTime(0.05, now + 0.08);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc2.connect(g2).connect(ctx.destination);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.23);
  }

  playShieldHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sharp electric zap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.18);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);

    this.playNoiseBurst(0.14, 1400, 0.16);
  }

  playShortCircuit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Heavy industrial arc blowout
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.45);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);

    this.playNoiseBurst(0.32, 950, 0.25);
  }

  playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playTickWarning() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(980, now);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playNoiseBurst(duration, cutoffFreq, volume) {
    const ctx = this.ctx;
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoffFreq;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start();
  }
}

window.IndustrialAudio = IndustrialAudio;
