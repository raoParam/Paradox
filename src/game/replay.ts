import type { RecordedFrame, TimelineRecording } from './types.ts';

/**
 * Deterministic fixed-timestep timeline recorder and synchronized playback engine.
 * Clones strictly replay recorded states by timeline-relative tick — never enemy AI.
 */
export class ReplayEngine {
  private recordings: TimelineRecording[] = [];
  private activeFrames: RecordedFrame[] = [];
  private activeTimeline = 1;

  public reset(): void {
    this.recordings = [];
    this.activeFrames = [];
    this.activeTimeline = 1;
  }

  public startTimeline(timeline: number): void {
    this.activeTimeline = timeline;
    this.activeFrames = [];
  }

  public recordFrame(frame: RecordedFrame): void {
    this.activeFrames.push({ ...frame });
  }

  public commitTimeline(): TimelineRecording {
    const recording: TimelineRecording = {
      timeline: this.activeTimeline,
      frames: this.activeFrames,
    };
    this.recordings.push(recording);
    this.activeFrames = [];
    return recording;
  }

  public getRecordings(): readonly TimelineRecording[] {
    return this.recordings;
  }

  public getRecordingCount(): number {
    return this.recordings.length;
  }

  public getActiveFrameCount(): number {
    return this.activeFrames.length;
  }

  /**
   * Sample a previously recorded timeline at the exact synchronized timeline-relative tick.
   * Returns null if recording index does not exist or tick is out of range.
   */
  public sample(recordingIndex: number, tick: number): RecordedFrame | null {
    const rec = this.recordings[recordingIndex];
    if (!rec || rec.frames.length === 0) return null;
    if (tick < 0) return rec.frames[0];
    if (tick >= rec.frames.length) return null;
    return rec.frames[tick];
  }
}
