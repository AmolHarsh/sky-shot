/**
 * All sounds are synthesised with the Web Audio API: no sound files, nothing to license, nothing to load.
 * The audio context starts on the first click, as browsers require.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private trackOsc: OscillatorNode | null = null;
  private trackGain: GainNode | null = null;
  enabled = true;

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.32;
    this.master.connect(this.ctx.destination);
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.32 : 0;
    if (!on) this.trackOff();
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.6, slideTo?: number, delay = 0) {
    if (!this.ctx || !this.master || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.5, hp = 800) {
    if (!this.ctx || !this.master || !this.enabled) return;
    const n = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  hit(combo = 0) { this.tone(660 + Math.min(combo, 8) * 45, 0.11, 'triangle', 0.55, 1320); }
  miss() { this.tone(180, 0.14, 'sine', 0.45, 110); }
  expire() { this.tone(300, 0.12, 'sine', 0.18, 220); }
  tick(final = false) { this.tone(final ? 1046 : 784, final ? 0.22 : 0.08, 'square', 0.18); }
  flash() { this.noise(0.35, 0.55, 1200); this.tone(90, 0.3, 'sine', 0.35, 50); }
  react(fast: boolean) { this.tone(fast ? 988 : 740, 0.16, 'triangle', 0.5, fast ? 1480 : 880); }
  early() { this.tone(240, 0.22, 'sawtooth', 0.2, 140); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.24, 'triangle', 0.4, undefined, i * 0.11)); }
  click() { this.tone(520, 0.05, 'square', 0.12); }

  /** A soft hum that rises while the cursor stays on the glider. */
  trackOn() {
    if (!this.ctx || !this.master || !this.enabled || this.trackOsc) return;
    this.trackOsc = this.ctx.createOscillator();
    this.trackGain = this.ctx.createGain();
    this.trackOsc.type = 'sine';
    this.trackOsc.frequency.value = 330;
    this.trackGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.trackGain.gain.exponentialRampToValueAtTime(0.12, this.ctx.currentTime + 0.08);
    this.trackOsc.connect(this.trackGain).connect(this.master);
    this.trackOsc.start();
  }
  trackPitch(share: number) { if (this.trackOsc && this.ctx) this.trackOsc.frequency.setTargetAtTime(300 + share * 260, this.ctx.currentTime, 0.1); }
  trackOff() {
    if (!this.ctx || !this.trackOsc || !this.trackGain) return;
    const o = this.trackOsc, g = this.trackGain;
    g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    o.stop(this.ctx.currentTime + 0.2);
    this.trackOsc = null;
    this.trackGain = null;
  }
}
