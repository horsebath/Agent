/**
 * Procedural audio engine using Web Audio API.
 * Vangelis-esque: analog synth pads, arpeggios, atmospheric drones.
 * All sound is synthesized - zero audio files.
 *
 * Think Blade Runner: lush detuned saw pads, slow arpeggios,
 * deep sub bass, vinyl crackle, rain ambience.
 */

type SoundType = 'gunshot' | 'jump' | 'doubleJump' | 'land' | 'footstep' | 'reload' | 'hit' | 'explosion' | 'pickup' | 'glitch' | 'droneHum' | 'droneShot' | 'empty';

export class AudioEngine {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private musicGain: GainNode;
  private sfxGain: GainNode;
  private ambientGain: GainNode;

  // Music state
  private musicPlaying = false;
  private musicTimer: number | null = null;
  private chordIndex = 0;
  private arpIndex = 0;
  private intensity = 0; // 0 = exploration, 1 = combat

  // Rain ambience
  private rainSource: AudioBufferSourceNode | null = null;

  // Drone hum (positional-ish, just gain based on proximity)
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;

  // Vinyl crackle
  private crackleGain: GainNode | null = null;

  private started = false;

  constructor() {
    this.ctx = new AudioContext();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.7;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.35;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.5;
    this.sfxGain.connect(this.masterGain);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.3;
    this.ambientGain.connect(this.masterGain);

    // Reverb send (convolver with generated impulse)
    this.initReverb();
  }

  private reverb: ConvolverNode | null = null;

  private initReverb(): void {
    this.reverb = this.ctx.createConvolver();
    // Generate impulse response - 3s decay, dark hall
    const length = this.ctx.sampleRate * 3;
    const impulse = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2.5);
      }
    }
    this.reverb.buffer = impulse;
    const reverbGain = this.ctx.createGain();
    reverbGain.gain.value = 0.25;
    this.reverb.connect(reverbGain);
    reverbGain.connect(this.masterGain);
  }

  /** Must be called from a user gesture (click) to unlock audio */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.startRainAmbience();
    this.startVinylCrackle();
    this.startMusic();
  }

  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v));
  }

  // --- AMBIENCE ---

  private startRainAmbience(): void {
    // Filtered noise for rain
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.rainSource = this.ctx.createBufferSource();
    this.rainSource.buffer = buffer;
    this.rainSource.loop = true;

    // Lowpass to make it sound like rain, not static
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.5;

    // Highpass to remove rumble
    const hpFilter = this.ctx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.value = 400;

    const rainGain = this.ctx.createGain();
    rainGain.gain.value = 0.08;

    this.rainSource.connect(filter);
    filter.connect(hpFilter);
    hpFilter.connect(rainGain);
    rainGain.connect(this.ambientGain);

    this.rainSource.start();
  }

  private startVinylCrackle(): void {
    // Sparse random clicks for vinyl texture
    const bufferSize = this.ctx.sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      // Mostly silent with random pops
      data[i] = Math.random() > 0.9999 ? (Math.random() * 2 - 1) * 0.8 : 0;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    this.crackleGain = this.ctx.createGain();
    this.crackleGain.gain.value = 0.15;

    source.connect(this.crackleGain);
    this.crackleGain.connect(this.ambientGain);
    source.start();
  }

  // --- MUSIC ---

  private startMusic(): void {
    if (this.musicPlaying) return;
    this.musicPlaying = true;
    this.scheduleNextChord();
  }

  stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  // Blade Runner-ish chord progression: Am - F - C - G (minor, nostalgic)
  // Using frequencies directly for that detuned analog feel
  private readonly chords = [
    { root: 55.0, notes: [220.0, 261.63, 329.63] },     // Am
    { root: 43.65, notes: [174.61, 220.0, 261.63] },    // F
    { root: 65.41, notes: [196.0, 261.63, 329.63] },    // C
    { root: 49.0, notes: [196.0, 246.94, 293.66] },     // G
  ];

  private scheduleNextChord(): void {
    if (!this.musicPlaying) return;

    const chord = this.chords[this.chordIndex % this.chords.length];
    const now = this.ctx.currentTime;
    const chordDuration = this.intensity > 0.5 ? 4 : 8; // Faster changes in combat

    // Pad - detuned sawtooth stack
    for (const freq of chord.notes) {
      this.playPad(freq, now, chordDuration);
      // Detuned layer for analog warmth
      this.playPad(freq * 1.003, now, chordDuration, 0.5);
    }

    // Sub bass
    this.playSubBass(chord.root, now, chordDuration);

    // Arpeggio - sparse in exploration, driving in combat
    const arpNotes = this.intensity > 0.5 ? 8 : 4;
    for (let i = 0; i < arpNotes; i++) {
      const note = chord.notes[this.arpIndex % chord.notes.length] * 2;
      const delay = (i / arpNotes) * chordDuration;
      this.playArp(note, now + delay);
      this.arpIndex++;
    }

    // Combat: add pulse
    if (this.intensity > 0.5) {
      for (let i = 0; i < chordDuration * 2; i++) {
        this.playPulse(now + i * 0.5);
      }
    }

    this.chordIndex++;
    this.musicTimer = window.setTimeout(
      () => this.scheduleNextChord(),
      chordDuration * 1000 - 100, // Slight overlap for legato
    );
  }

  private playPad(freq: number, time: number, duration: number, gainMul = 1): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = freq;

    // Lowpass filter with slow envelope - that Vangelis warmth
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(400, time);
    filter.frequency.linearRampToValueAtTime(1200, time + duration * 0.3);
    filter.frequency.linearRampToValueAtTime(600, time + duration);
    filter.Q.value = 2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.04 * gainMul, time + 1.5);
    gain.gain.setValueAtTime(0.04 * gainMul, time + duration - 2);
    gain.gain.linearRampToValueAtTime(0, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    if (this.reverb) gain.connect(this.reverb);

    osc.start(time);
    osc.stop(time + duration + 0.1);
  }

  private playSubBass(freq: number, time: number, duration: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.12, time + 0.5);
    gain.gain.setValueAtTime(0.12, time + duration - 1);
    gain.gain.linearRampToValueAtTime(0, time + duration);

    osc.connect(gain);
    gain.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + duration + 0.1);
  }

  private playArp(freq: number, time: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(0.03, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.5);

    // Delay send for that spacey feel
    const delay = this.ctx.createDelay();
    delay.delayTime.value = 0.375; // Dotted eighth
    const delayGain = this.ctx.createGain();
    delayGain.gain.value = 0.3;

    osc.connect(gain);
    gain.connect(this.musicGain);
    gain.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(this.musicGain);
    if (this.reverb) gain.connect(this.reverb);

    osc.start(time);
    osc.stop(time + 0.6);
  }

  private playPulse(time: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 55;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.02, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 200;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + 0.2);
  }

  // --- SOUND EFFECTS ---

  play(type: SoundType, volume = 1): void {
    if (!this.started) return;
    const now = this.ctx.currentTime;

    switch (type) {
      case 'gunshot': {
        // Noise burst + low thump + energy whine
        this.playNoiseBurst(now, 0.08, 2000, 0.3 * volume);
        this.playTone(now, 80, 0.15, 'sine', 0.4 * volume, 30);
        // Sci-fi energy discharge
        this.playTone(now, 1200, 0.2, 'sawtooth', 0.08 * volume, 200);
        break;
      }
      case 'droneShot': {
        this.playTone(now, 800, 0.15, 'square', 0.1 * volume, 200);
        this.playNoiseBurst(now, 0.05, 3000, 0.1 * volume);
        break;
      }
      case 'jump': {
        this.playTone(now, 200, 0.15, 'sine', 0.15 * volume, 400);
        break;
      }
      case 'doubleJump': {
        this.playTone(now, 300, 0.2, 'sine', 0.15 * volume, 600);
        this.playTone(now + 0.05, 450, 0.15, 'sine', 0.1 * volume, 900);
        break;
      }
      case 'land': {
        this.playNoiseBurst(now, 0.08, 500, 0.2 * volume);
        this.playTone(now, 60, 0.1, 'sine', 0.2 * volume, 40);
        break;
      }
      case 'footstep': {
        this.playNoiseBurst(now, 0.04, 800, 0.08 * volume);
        break;
      }
      case 'reload': {
        // Click-clack of cylinder
        this.playNoiseBurst(now, 0.03, 4000, 0.15 * volume);
        this.playNoiseBurst(now + 0.15, 0.03, 3000, 0.15 * volume);
        this.playNoiseBurst(now + 0.4, 0.05, 2000, 0.2 * volume);
        break;
      }
      case 'empty': {
        this.playNoiseBurst(now, 0.02, 5000, 0.1 * volume);
        break;
      }
      case 'hit': {
        this.playTone(now, 150, 0.1, 'square', 0.2 * volume, 50);
        this.playNoiseBurst(now, 0.05, 1500, 0.15 * volume);
        break;
      }
      case 'explosion': {
        this.playNoiseBurst(now, 0.5, 800, 0.5 * volume);
        this.playTone(now, 50, 0.4, 'sine', 0.4 * volume, 20);
        this.playNoiseBurst(now + 0.1, 0.3, 400, 0.3 * volume);
        break;
      }
      case 'pickup': {
        // Ethereal chime - memory fragment
        this.playTone(now, 880, 0.5, 'sine', 0.1 * volume);
        this.playTone(now + 0.1, 1318.5, 0.5, 'sine', 0.08 * volume);
        this.playTone(now + 0.2, 1760, 0.8, 'sine', 0.06 * volume);
        if (this.reverb) {
          // Extra reverb send for pickups
        }
        break;
      }
      case 'glitch': {
        // Digital corruption sound
        for (let i = 0; i < 5; i++) {
          this.playTone(now + i * 0.03, Math.random() * 2000, 0.02, 'square', 0.05 * volume);
        }
        this.playNoiseBurst(now, 0.15, 5000, 0.1 * volume);
        break;
      }
    }
  }

  private playTone(
    time: number,
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
  ): void {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), time + duration);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    if (this.reverb) gain.connect(this.reverb);

    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  private playNoiseBurst(time: number, duration: number, filterFreq: number, volume: number): void {
    const bufferSize = Math.ceil(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    if (this.reverb) gain.connect(this.reverb);

    source.start(time);
  }

  /** Continuous drone hum that gets louder near enemies */
  setDroneProximity(proximity: number): void {
    if (!this.started) return;

    if (!this.droneOsc) {
      this.droneOsc = this.ctx.createOscillator();
      this.droneOsc.type = 'sawtooth';
      this.droneOsc.frequency.value = 65;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 300;

      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0;

      this.droneOsc.connect(filter);
      filter.connect(this.droneGain);
      this.droneGain.connect(this.ambientGain);
      this.droneOsc.start();
    }

    if (this.droneGain) {
      this.droneGain.gain.setTargetAtTime(proximity * 0.08, this.ctx.currentTime, 0.1);
    }
  }

  setMasterVolume(v: number): void {
    this.masterGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
}
