import type { GameSettings } from './types.ts';

/**
 * Lightweight procedural Web Audio synthesizer + optional haptic vibration helper.
 * Zero external assets — works completely offline.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private vibrationEnabled = true;
  private volume = 0.7;

  public configure(settings: Pick<GameSettings, 'soundEnabled' | 'volume' | 'vibrationEnabled'>): void {
    this.enabled = settings.soundEnabled;
    this.volume = Math.max(0, Math.min(1, settings.volume));
    this.vibrationEnabled = settings.vibrationEnabled;
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.vibrationEnabled || typeof navigator === 'undefined') return;
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // ignore unsupported vibration API
    }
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
    this.tone('triangle', 540, 120, 0.2, 0.22);
    this.tone('sine', 260, 82, 0.24, 0.16);
  }

  public playCloneAttack(): void {
    this.tone('sawtooth', 260, 95, 0.15, 0.075);
  }

  public playDash(): void {
    this.tone('sine', 240, 650, 0.11, 0.13);
    this.tone('triangle', 120, 320, 0.13, 0.08);
    this.vibrate(14);
  }

  public playShard(comboCount: number, locked: boolean): void {
    const notes = [523.25, 659.25, 783.99, 987.77];
    const base = notes[Math.min(notes.length - 1, Math.max(0, comboCount - 1))];
    this.tone('sine', base, base * 1.12, 0.18, 0.2);
    this.tone('triangle', base * 1.5, base * 1.5, 0.24, 0.11, 0.045);
    this.vibrate(locked ? [20, 35, 30] : 18);
    if (locked) {
      this.tone('sine', 1046.5, 1046.5, 0.36, 0.14, 0.09);
    }
  }

  public playCloneStun(): void {
    this.tone('square', 440, 170, 0.12, 0.095);
    this.tone('sine', 880, 340, 0.14, 0.08, 0.02);
  }

  public playNearMiss(): void {
    this.tone('sine', 880, 1280, 0.09, 0.09);
    this.tone('triangle', 1120, 1480, 0.08, 0.06, 0.03);
  }

  public playPlayerHit(): void {
    this.tone('sawtooth', 165, 45, 0.28, 0.26);
    this.tone('square', 110, 38, 0.22, 0.14);
    this.vibrate([45, 30, 55]);
  }

  public playReflect(): void {
    this.tone('triangle', 740, 1480, 0.14, 0.18);
    this.tone('sine', 1480, 980, 0.22, 0.12, 0.05);
    this.vibrate(25);
  }

  public playLaser(): void {
    this.tone('sawtooth', 920, 260, 0.22, 0.14);
    this.tone('sine', 1400, 420, 0.18, 0.11);
    this.vibrate(20);
  }

  public playBombPlant(): void {
    this.tone('square', 360, 280, 0.09, 0.1);
  }

  public playBombExplode(): void {
    this.tone('sawtooth', 180, 38, 0.34, 0.22);
    this.tone('triangle', 320, 62, 0.26, 0.16);
    this.vibrate([35, 25, 40]);
  }

  public playRewind(): void {
    this.tone('sine', 1040, 240, 0.22, 0.15);
    this.tone('triangle', 220, 880, 0.24, 0.12, 0.08);
    this.vibrate([18, 25, 18]);
  }

  public playTimeFreeze(): void {
    this.tone('triangle', 480, 75, 0.42, 0.2);
    this.tone('sine', 960, 140, 0.36, 0.1);
    this.vibrate(32);
  }

  public playGhost(): void {
    this.tone('sine', 420, 820, 0.24, 0.11);
    this.tone('sine', 640, 480, 0.22, 0.09, 0.08);
    this.vibrate(18);
  }

  public playTeleport(): void {
    this.tone('sine', 300, 1280, 0.12, 0.14);
    this.tone('triangle', 1280, 380, 0.14, 0.1, 0.04);
    this.vibrate(20);
  }

  public playPortalWarp(): void {
    this.tone('sine', 360, 920, 0.16, 0.12);
    this.tone('sine', 920, 480, 0.16, 0.09, 0.05);
    this.vibrate(15);
  }

  public playMeteorImpact(): void {
    this.tone('sawtooth', 140, 36, 0.28, 0.18);
    this.vibrate(22);
  }

  public playCountdownBeat(go: boolean): void {
    if (go) {
      this.tone('triangle', 783.99, 1046.5, 0.2, 0.15);
      this.vibrate(18);
    } else {
      this.tone('sine', 440, 420, 0.09, 0.1);
    }
  }

  public playCardSelect(): void {
    this.tone('sine', 523.25, 783.99, 0.16, 0.14);
    this.tone('triangle', 783.99, 1046.5, 0.22, 0.11, 0.05);
    this.vibrate(20);
  }

  public playTimelineShift(): void {
    this.tone('sawtooth', 120, 480, 0.28, 0.12);
    this.tone('sine', 480, 190, 0.38, 0.16, 0.16);
    this.tone('triangle', 240, 720, 0.22, 0.08, 0.28);
    this.vibrate([22, 30, 22]);
  }

  public playVictory(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      this.tone('triangle', freq, freq, 0.5, 0.14, i * 0.09);
    });
    this.vibrate([30, 40, 30, 40, 60]);
  }

  public playGameOver(): void {
    const notes = [293.66, 246.94, 196.0, 130.81];
    notes.forEach((freq, i) => {
      this.tone('sawtooth', freq, freq * 0.96, 0.32, 0.12, i * 0.1);
    });
    this.vibrate([60, 40, 90]);
  }

  public playUiClick(): void {
    this.tone('sine', 640, 480, 0.06, 0.08);
  }

  public playLobbyPulse(): void {
    // Only play if AudioContext is already unlocked by user interaction
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.tone('sine', 520, 780, 0.14, 0.06);
    this.vibrate(8);
  }

  public playGameEnter(): void {
    this.tone('sawtooth', 140, 620, 0.28, 0.11);
    this.tone('triangle', 420, 960, 0.24, 0.1, 0.05);
    this.vibrate([16, 22, 26]);
  }
}
