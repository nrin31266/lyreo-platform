/** All controller times are relative to the selected clip, in milliseconds. */
export type LoopRange = { startMs: number; endMs: number };
export type Playback = {
  positionMs: number;
  durationMs: number;
  playing: boolean;
  rate: number;
  rates: readonly number[];
  loop: LoopRange | null;
  play(): void;
  pause(): void;
  seek(ms: number): void;
  setRate(rate: number): void;
  setLoop(loop: LoopRange | null): void;
  setStopAt(ms: number | null): void;
};
export type PlaybackProps = {
  sourceStartMs?: number;
  sourceEndMs?: number;
  defaultRate?: number;
  onController?: (value: Playback | null) => void;
};
