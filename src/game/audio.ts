import type { GameSettings } from './types.ts';

/**
 * Lightweight procedural Web Audio synthesizer.
 * Zero external audio assets — works completely offline.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.7;

  public configure(settings: Pick<GameSettings, 'soundEnabled' | 'volume'>): void {
    this.enabled = settings.soundEnabled;
    this.volume = Math.max(0, Math.min(1, settings.volume));
  }

  public unlock(): void {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private tone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + durationSec);

    const vol = gainPeak * this.volume;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playAttack(): void {
    this.tone('triangle', 520, 120, 0.2, 0.22);
    this.tone('sine', 260, 80, 0.24, 0.16);
  }

  public playCloneAttack(): void {
    this.tone('sawtooth', 260, 95, 0.16, 0.08);
  }

  public playDash(): void {
    this.tone('sine', 240, 620, 0.11, 0.13);
    this.tone('triangle', 120, 320, 0.13, 0.08);
  }

  public playShard(countInTimeline: number): void {
    const notes = [523.25, 659.25, 783.99];
    const base = notes[Math.min(notes.length - 1, Math.max(0, countInTimeline - 1))];
    this.tone('sine', base, base * 1.12, 0.18, 0.2);
    this.tone('triangle', base * 1.5, base * 1.5, 0.24, 0.11, 0.045);
    if (countInTimeline >= 3) {
      // Extra lock-in chord
      this.tone('sine', 1046.5, 1046.5, 0.36, 0.14, 0.09);
    }
  }

  public playCloneStun(): void {
    this.tone('square', 440, 170, 0.12, 0.1);
    this.tone('sine', 880, 340, 0.14, 0.08, 0.02);
  }

  public playPlayerHit(): void {
    this.tone('sawtooth', 160, 48, 0.26, 0.26);
    this.tone('square', 110, 40, 0.2, 0.14);
  }

  public playTimelineShift(): void {
    this.tone('sawtooth', 120, 480, 0.28, 0.12);
    this.tone('sine', 480, 190, 0.38, 0.16, 0.16);
    this.tone('triangle', 240, 720, 0.22, 0.08, 0.28);
  }

  public playVictory(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      this.tone('triangle', freq, freq, 0.5, 0.14, i * 0.09);
    });
  }

  public playGameOver(): void {
    const notes = [293.66, 246.94, 196.0, 130.81];
    notes.forEach((freq, i) => {
      this.tone('sawtooth', freq, freq * 0.96, 0.32, 0.12, i * 0.1);
    });
  }

  public playUiClick(): void {
    this.tone('sine', 640, 480, 0.06, 0.08);
  }
}
