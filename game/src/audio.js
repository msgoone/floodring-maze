// Procedural WebAudio: drips, key chimes, ring alarm, drain splash, win arpeggio.
// No audio files, no network. Starts on first user gesture; M or the chip mutes.
export class FloodAudio {
  constructor() { this.ctx = null; this.muted = false; this.dripTimer = 0; }
  ensure() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }
  tone(freq, dur, type = 'sine', gain = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master); osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  noise(dur, gain = 0.25, freq = 900) {
    if (!this.ctx || this.muted) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(this.master); src.start();
  }
  key(n) { this.tone(660 + n * 220, 0.35, 'triangle', 0.25); this.tone(1320 + n * 220, 0.5, 'sine', 0.15, null, 0.07); }
  drain() { this.noise(0.7, 0.35, 500); this.tone(220, 0.7, 'sine', 0.2, 55); }
  ringAlarm(ring) { for (let i = 0; i < 3; i++) this.tone(880 + ring * 60, 0.16, 'square', 0.08, null, i * 0.2); }
  splash() { this.noise(0.25, 0.18, 1400); }
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.22, null, i * 0.12)); }
  lose() { this.tone(392, 1.1, 'sawtooth', 0.12, 98); this.noise(1.0, 0.2, 400); }
  tick(dt, waterFrac) {
    if (!this.ctx || this.muted) return;
    this.dripTimer -= dt;
    if (this.dripTimer <= 0) {
      this.dripTimer = 1.6 - waterFrac * 1.1 + Math.random() * 0.5;
      this.tone(1400 + Math.random() * 900, 0.09, 'sine', 0.05, 700);
    }
  }
}
