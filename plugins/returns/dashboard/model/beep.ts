import type { ScanReport } from './scan-list';

const HIGH_HZ = 880;
const LOW_HZ = 220;
/** One high note for an added return, two low ones for anything else. */
const NOTES: Readonly<Record<ScanReport['tone'], readonly number[]>> = { hit: [HIGH_HZ], miss: [LOW_HZ, LOW_HZ] };
const NOTE_SECONDS = 0.12;
const NOTE_EVERY_SECONDS = 0.18;
const VOLUME = 0.2;

interface Connectable {
  connect(to: unknown): unknown;
}

/** What a beep needs of an `AudioContext`; the model stays free of browser types, the page passes the real one. */
export interface BeepContext {
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  createOscillator(): Connectable & {
    readonly frequency: { value: number };
    start(at: number): void;
    stop(at: number): void;
  };
  createGain(): Connectable & { readonly gain: { value: number } };
}

function play(context: BeepContext, frequency: number, at: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.value = VOLUME;
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + NOTE_SECONDS);
}

/** Beeps with one audio context, made at the first beep so that a scan (a key press) lets it sound. */
export function createBeeper(makeContext: () => BeepContext): (tone: ScanReport['tone']) => void {
  let context: BeepContext | undefined;
  return (tone) => {
    try {
      context ??= makeContext();
      const audio = context;
      void audio.resume();
      NOTES[tone].forEach((frequency, index) => {
        play(audio, frequency, audio.currentTime + index * NOTE_EVERY_SECONDS);
      });
    } catch {
      // Sound is only a hint: a browser without audio, or one that blocks it, still shows and announces every result.
    }
  };
}
