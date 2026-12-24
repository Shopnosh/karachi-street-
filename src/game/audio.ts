import type { CharacterId, RadioStationId } from './types';
import { CHARACTERS } from './types';

/**
 * Pure Web Audio API procedural sound engine + optional Web Speech API voice-overs.
 * Zero external audio files — 100% browser-native and zero-404.
 */
export class KarachiAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private radioTimer: number | null = null;
  private radioStep = 0;

  public muted = false;
  public voiceEnabled = true;
  public radioStation: RadioStationId = 'desi_fm';
  private started = false;

  public unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Engine synth (sawtooth + sub triangle through warm lowpass)
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 27.5;

      this.engineOsc.connect(engineFilter);
      this.engineSubOsc.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // White noise buffer reused for rain & tire screech
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Soft rain bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1850;
      rainFilter.Q.value = 0.6;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.04;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Tire screech bed
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const screechFilter = this.ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1350;
      screechFilter.Q.value = 7.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      // Police siren synth
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenOsc.frequency.value = 620;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      this.started = true;
      this.startRadioLoop();
    } catch {
      // Ignore audio failures in restricted environments
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
    if (m && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public setRadioStation(station: RadioStationId) {
    this.radioStation = station;
  }

  public updateContinuous(
    speedRatio: number,
    inVehicle: boolean,
    isEV: boolean,
    drifting: boolean,
    rainIntensity: number,
    wantedLevel: number,
    timeSec: number
  ) {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;

    // Engine pitch & timbre (EV is smooth futuristic hum, tuner is raspy growl)
    const baseFreq = isEV ? 110 + speedRatio * 290 : 48 + speedRatio * 145;
    this.engineOsc.type = isEV ? 'sine' : 'sawtooth';
    this.engineOsc.frequency.setTargetAtTime(baseFreq, t, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.06);
    this.engineGain.gain.setTargetAtTime(
      inVehicle ? (isEV ? 0.08 + speedRatio * 0.09 : 0.1 + speedRatio * 0.14) : 0,
      t,
      0.08
    );

    // Rain ambience
    this.rainGain?.gain.setTargetAtTime(0.08 * rainIntensity, t, 0.25);

    // Tire screech
    this.screechGain?.gain.setTargetAtTime(drifting && speedRatio > 0.22 ? 0.085 : 0, t, 0.05);

    // Distant police siren when chased
    if (this.sirenOsc && this.sirenGain) {
      const sirenVol = wantedLevel > 0 ? 0.045 : 0;
      const sirenFreq = 640 + Math.sin(timeSec * 4.5) * 190;
      this.sirenOsc.frequency.setTargetAtTime(sirenFreq, t, 0.06);
      this.sirenGain.gain.setTargetAtTime(sirenVol, t, 0.2);
    }
  }

  public playHorn() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [392, 494].forEach((freq) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(t);
      o.stop(t + 0.3);
    });
  }

  public playImpact(strength = 0.6) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.16);
    g.gain.setValueAtTime(Math.min(0.32, 0.1 + strength * 0.22), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(t);
    o.stop(t + 0.2);
  }

  public playCheckpoint() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      const o = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.001, t + idx * 0.07);
      g.gain.linearRampToValueAtTime(0.16, t + idx * 0.07 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.07 + 0.32);
      o.connect(g);
      g.connect(this.masterGain!);
      o.start(t + idx * 0.07);
      o.stop(t + idx * 0.07 + 0.35);
    });
  }

  public speakDialogue(speakerId: CharacterId | 'dispatch', text: string) {
    if (!this.voiceEnabled || this.muted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-IN';
      if (speakerId !== 'dispatch') {
        const prof = CHARACTERS[speakerId];
        utter.pitch = prof.voicePitch;
        utter.rate = prof.voiceRate;
      } else {
        utter.pitch = 0.88;
        utter.rate = 1.05;
      }
      utter.volume = 0.72;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore if speech synthesis is blocked
    }
  }

  private startRadioLoop() {
    if (this.radioTimer !== null) return;
    const desiScale = [261.63, 277.18, 329.63, 349.23, 392.0, 415.3, 493.88, 523.25]; // Bhairav / desi night groove
    const synthScale = [146.83, 174.61, 220.0, 261.63, 293.66, 329.63];

    this.radioTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || this.muted || this.radioStation === 'off') return;
      if (this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const step = this.radioStep++;

      if (this.radioStation === 'desi_fm') {
        // Subtle tabla-like kick + melodic Bhairav pluck
        if (step % 2 === 0) {
          const kick = this.ctx.createOscillator();
          const kg = this.ctx.createGain();
          kick.frequency.setValueAtTime(step % 4 === 0 ? 128 : 165, t);
          kick.frequency.exponentialRampToValueAtTime(48, t + 0.14);
          kg.gain.setValueAtTime(0.08, t);
          kg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          kick.connect(kg);
          kg.connect(this.masterGain);
          kick.start(t);
          kick.stop(t + 0.17);
        }
        if (step % 2 === 1 || step % 4 === 0) {
          const note = desiScale[(step * 3) % desiScale.length];
          const pl = this.ctx.createOscillator();
          const pg = this.ctx.createGain();
          pl.type = 'triangle';
          pl.frequency.value = note;
          pg.gain.setValueAtTime(0.036, t);
          pg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
          pl.connect(pg);
          pg.connect(this.masterGain);
          pl.start(t);
          pl.stop(t + 0.3);
        }
      } else if (this.radioStation === 'night_drive') {
        const bass = synthScale[Math.floor(step / 4) % synthScale.length] * 0.5;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sawtooth';
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 420;
        o.frequency.value = bass * (step % 2 === 0 ? 1 : 2);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        o.connect(f);
        f.connect(g);
        g.connect(this.masterGain);
        o.start(t);
        o.stop(t + 0.22);
      } else if (this.radioStation === 'karachi_news' && step % 32 === 4) {
        this.speakDialogue(
          'dispatch',
          'Karachi Night FM update: Heavy traffic on Shahrah-e-Faisal, drive sharp and avoid Port Road blockades.'
        );
      }
    }, 260);
  }

  public dispose() {
    if (this.radioTimer !== null) {
      window.clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
