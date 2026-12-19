// Small synthesized sound effects and campaign music. No audio files needed.

// Campaign music: a slow tune in D minor at 80 beats a minute, four beats to a bar,
// eight bars that loop. Each bar has pad notes, a bass note, a melody pool and a
// rhythm pattern (eighth-note slots; null is a rest, a number picks a pool note).
const MUSIC_BEAT = 60 / 80;
const MUSIC_BAR = MUSIC_BEAT * 4;
const MUSIC_BARS = [
  { pad: [50, 57, 62, 65], bass: 38, pool: [62, 65, 69, 72, 74], pat: [0, null, 1, null, 2, null, 1, null] }, // Dm
  { pad: [50, 57, 62, 65], bass: 38, pool: [62, 65, 69, 72, 74], pat: [null, 2, 3, null, 4, null, 3, null] }, // Dm
  { pad: [46, 53, 58, 62], bass: 46, pool: [62, 65, 70, 74, 77], pat: [0, null, 2, 1, null, 3, null, null] }, // Bb
  { pad: [41, 53, 57, 60], bass: 41, pool: [60, 65, 69, 72, 74], pat: [0, null, 1, null, 2, 3, null, null] }, // F
  { pad: [50, 57, 62, 65], bass: 38, pool: [62, 65, 69, 72, 74], pat: [null, 1, null, 2, 3, null, 4, null] }, // Dm
  { pad: [45, 57, 60, 64], bass: 45, pool: [60, 64, 67, 69, 72], pat: [0, null, 2, null, 1, 0, null, null] }, // Am
  { pad: [46, 53, 58, 62], bass: 46, pool: [62, 65, 70, 74, 77], pat: [null, 0, 1, null, 2, null, 3, 2] }, // Bb
  { pad: [45, 52, 57, 61], bass: 45, pool: [61, 64, 69, 73, 76], pat: [0, null, 1, null, 2, null, null, null] }, // A
];
const MUSIC_VOLUME = 0.42;
const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.musicOn = false;
    this.musicTimer = null;
    this.musicBus = null;
    this.musicBar = 0;
    this.musicNext = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    const len = Math.floor(this.ctx.sampleRate * 1.0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  _noise({ dur = 0.2, gain = 0.4, type = 'bandpass', freq = 800, q = 1, sweepTo = null, attack = 0.005, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  _tone({ freq = 440, toFreq = null, dur = 0.2, gain = 0.3, type = 'sine', attack = 0.005, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  swing(v = 1) {
    this._noise({ dur: 0.2, gain: 0.26 * v, type: 'bandpass', freq: 1500, sweepTo: 360, q: 1.2, attack: 0.03 });
  }

  hit(v = 1) {
    this._tone({ freq: 150, toFreq: 55, dur: 0.18, gain: 0.55 * v, type: 'sine' });
    this._noise({ dur: 0.12, gain: 0.45 * v, type: 'lowpass', freq: 1100, sweepTo: 250, q: 0.7 });
    this._noise({ dur: 0.06, gain: 0.2 * v, type: 'highpass', freq: 2400, q: 0.5 });
  }

  hurt() {
    this._tone({ freq: 110, toFreq: 45, dur: 0.25, gain: 0.65, type: 'triangle' });
    this._noise({ dur: 0.2, gain: 0.4, type: 'lowpass', freq: 700, sweepTo: 180 });
    this._tone({ freq: 230, toFreq: 140, dur: 0.2, gain: 0.14, type: 'sawtooth', delay: 0.02 });
  }

  clang() {
    this._tone({ freq: 1900, dur: 0.3, gain: 0.2, type: 'triangle' });
    this._tone({ freq: 2750, dur: 0.22, gain: 0.12, type: 'square' });
    this._noise({ dur: 0.08, gain: 0.3, type: 'highpass', freq: 3000 });
  }

  hoof(v = 0.6) {
    this._tone({ freq: 95, toFreq: 45, dur: 0.09, gain: 0.32 * v, type: 'sine' });
    this._noise({ dur: 0.06, gain: 0.14 * v, type: 'lowpass', freq: 500 });
  }

  bow(v = 1) {
    this._noise({ dur: 0.12, gain: 0.2 * v, type: 'bandpass', freq: 900, sweepTo: 300, q: 1.5 });
    this._tone({ freq: 180, toFreq: 90, dur: 0.12, gain: 0.16 * v, type: 'triangle' });
  }

  order() {
    this._tone({ freq: 392, dur: 0.16, gain: 0.16, type: 'triangle' });
    this._tone({ freq: 523, dur: 0.22, gain: 0.16, type: 'triangle', delay: 0.1 });
  }

  kill() {
    this._tone({ freq: 660, toFreq: 990, dur: 0.14, gain: 0.15, type: 'triangle' });
    this._tone({ freq: 990, dur: 0.25, gain: 0.09, type: 'triangle', delay: 0.09 });
  }

  // Low horn when an enemy host breaks and starts to run.
  rout() {
    this._tone({ freq: 220, toFreq: 110, dur: 0.6, gain: 0.22, type: 'sawtooth', attack: 0.05 });
    this._tone({ freq: 165, toFreq: 82, dur: 0.75, gain: 0.2, type: 'triangle', delay: 0.18 });
  }

  victory() {
    [392, 494, 587, 784].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.55, gain: 0.17, type: 'triangle', delay: i * 0.14 });
    });
  }

  defeat() {
    [294, 247, 196, 147].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.7, gain: 0.18, type: 'triangle', delay: i * 0.2 });
    });
  }

  // ------------------------------------------------------------ Campaign music
  // Soft pad chords, a slow plucked melody and a low drum. Nothing is recorded;
  // every note is made here. Call startCampaignMusic after the first click (unlock).
  startCampaignMusic() {
    if (!this.ctx || this.musicOn) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.musicOn = true;
    this.musicBar = 0;
    this.musicNext = this.ctx.currentTime + 0.15;
    const bus = this.ctx.createGain();
    const t = this.ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, t);
    bus.gain.linearRampToValueAtTime(MUSIC_VOLUME, t + 1.4);
    bus.connect(this.master);
    this.musicBus = bus;
    this.musicTimer = window.setInterval(() => this._scheduleMusic(), 100);
    this._scheduleMusic();
  }

  stopCampaignMusic() {
    this.musicOn = false;
    if (this.musicTimer) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    const bus = this.musicBus;
    this.musicBus = null;
    if (!bus || !this.ctx) return;
    // Fade the music bus out, so notes already queued go quiet with it.
    const t = this.ctx.currentTime;
    try {
      const g = bus.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.0001, t + 0.35);
    } catch { /* ignore */ }
    window.setTimeout(() => {
      try { bus.disconnect(); } catch { /* ignore */ }
    }, 900);
  }

  _scheduleMusic() {
    if (!this.musicOn || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.musicNext < now - 0.25) this.musicNext = now + 0.12;
    while (this.musicNext < now + 0.3) {
      if (!this.muted && this.musicBus) this._playMusicBar(this.musicBar, this.musicNext);
      this.musicBar = (this.musicBar + 1) % MUSIC_BARS.length;
      this.musicNext += MUSIC_BAR;
    }
  }

  _playMusicBar(index, t) {
    const bar = MUSIC_BARS[index];
    this._musicPad(bar.pad, t, MUSIC_BAR);
    this._musicBass(bar.bass, t, MUSIC_BEAT * 1.9, 0.13);
    this._musicBass(bar.bass, t + MUSIC_BEAT * 2, MUSIC_BEAT * 1.6, 0.085);
    this._musicDrum(t, 0.14);
    this._musicDrum(t + MUSIC_BEAT * 2, 0.09);
    const eighth = MUSIC_BEAT / 2;
    for (let i = 0; i < bar.pat.length; i += 1) {
      const pick = bar.pat[i];
      if (pick == null) continue;
      const midi = bar.pool[pick];
      if (midi == null) continue;
      const accent = i === 0 ? 1 : (i === 4 ? 0.85 : 0.72);
      this._musicPluck(midi, t + i * eighth + 0.004, 0.08 * accent, 1.0);
    }
  }

  _musicPad(notes, t, dur) {
    if (!this.musicBus) return;
    const ctx = this.ctx;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(760, t);
    filter.Q.value = 0.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.032, t + 0.9);
    g.gain.setValueAtTime(0.032, t + dur - 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    filter.connect(g);
    g.connect(this.musicBus);
    for (const midi of notes) {
      const f = midiFreq(midi);
      for (const detune of [-6, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        osc.detune.setValueAtTime(detune, t);
        osc.connect(filter);
        osc.start(t);
        osc.stop(t + dur + 0.7);
      }
    }
  }

  _musicBass(midi, t, dur, gain) {
    if (!this.musicBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiFreq(midi), t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _musicPluck(midi, t, gain, dur) {
    if (!this.musicBus) return;
    const ctx = this.ctx;
    const f = midiFreq(midi);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    // A soft octave on top gives the pluck a bright edge.
    const top = ctx.createOscillator();
    top.type = 'sine';
    top.frequency.setValueAtTime(f * 2, t);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.linearRampToValueAtTime(gain * 0.22, t + 0.006);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.5);
    top.connect(g2);
    g2.connect(this.musicBus);
    top.start(t);
    top.stop(t + dur * 0.5 + 0.05);
  }

  _musicDrum(t, gain) {
    if (!this.musicBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(82, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  // ------------------------------------------------------------ Campaign map effects
  click() {
    this._noise({ dur: 0.045, gain: 0.14, type: 'bandpass', freq: 1200, q: 2, sweepTo: 700 });
    this._tone({ freq: 520, toFreq: 320, dur: 0.05, gain: 0.08, type: 'triangle' });
  }

  page() {
    this._noise({ dur: 0.2, gain: 0.16, type: 'bandpass', freq: 650, sweepTo: 1900, q: 1.1, attack: 0.04 });
  }

  // Soft hoof step while the party rides on the map.
  step(v = 1) {
    this._tone({ freq: 82, toFreq: 46, dur: 0.07, gain: 0.12 * v, type: 'sine' });
    this._noise({ dur: 0.05, gain: 0.07 * v, type: 'lowpass', freq: 420, sweepTo: 180 });
  }

  coin() {
    this._tone({ freq: 1760, dur: 0.09, gain: 0.075, type: 'triangle' });
    this._tone({ freq: 2349, dur: 0.16, gain: 0.07, type: 'triangle', delay: 0.055 });
    this._noise({ dur: 0.04, gain: 0.06, type: 'highpass', freq: 4200 });
  }

  recruit() {
    this._tone({ freq: 120, toFreq: 70, dur: 0.12, gain: 0.2, type: 'sine' });
    this._noise({ dur: 0.07, gain: 0.1, type: 'lowpass', freq: 500 });
    this.coin();
  }

  contract() {
    this._tone({ freq: 587.33, dur: 0.18, gain: 0.1, type: 'triangle' });
    this._tone({ freq: 783.99, dur: 0.32, gain: 0.1, type: 'triangle', delay: 0.1 });
  }

  // Rewards: a contract or royal quest is done.
  quest() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ freq: f, dur: 0.36, gain: 0.11, type: 'triangle', delay: i * 0.09 });
    });
  }

  // A distant town bell at the start of a new day.
  bell() {
    this._tone({ freq: 392, dur: 1.7, gain: 0.09, type: 'sine', attack: 0.01 });
    this._tone({ freq: 784, dur: 1.1, gain: 0.03, type: 'sine', attack: 0.01, delay: 0.02 });
    this._tone({ freq: 1176, dur: 0.7, gain: 0.015, type: 'sine', attack: 0.01, delay: 0.04 });
  }

  // Low horn for bad news: a siege, a raid or a lost town.
  warn() {
    this._tone({ freq: 174.6, toFreq: 130.8, dur: 0.7, gain: 0.2, type: 'sawtooth', attack: 0.08 });
    this._tone({ freq: 130.8, toFreq: 98, dur: 0.55, gain: 0.16, type: 'triangle', delay: 0.24 });
  }

  // Loot: a thud and a small clink of coins.
  loot() {
    this._tone({ freq: 196, toFreq: 130, dur: 0.14, gain: 0.18, type: 'sine' });
    this._noise({ dur: 0.1, gain: 0.1, type: 'lowpass', freq: 700 });
    this._tone({ freq: 1568, dur: 0.08, gain: 0.07, type: 'triangle', delay: 0.06 });
    this._tone({ freq: 2093, dur: 0.16, gain: 0.06, type: 'triangle', delay: 0.11 });
  }

  good() {
    this._tone({ freq: 659.25, dur: 0.16, gain: 0.09, type: 'triangle' });
    this._tone({ freq: 880, dur: 0.28, gain: 0.09, type: 'triangle', delay: 0.09 });
  }

  // Short war horn when a fight starts from the map.
  horn() {
    this._tone({ freq: 146.8, toFreq: 220, dur: 0.5, gain: 0.2, type: 'sawtooth', attack: 0.06 });
    this._tone({ freq: 220, dur: 0.5, gain: 0.12, type: 'triangle', delay: 0.1 });
  }
}
