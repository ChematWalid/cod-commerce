import type { VelocitySlide, VelocityValkey, VelocityWindow } from '../../infrastructure/velocity-valkey';

/** An in-memory stand-in for the velocity sorted sets, which fails every call while `down`. */
export class FakeVelocityValkey implements VelocityValkey {
  readonly sets = new Map<string, Map<string, number>>();
  readonly expiries = new Map<string, number>();
  down = false;

  slide(windows: readonly VelocityWindow[], { score, cutoff, ttlSeconds, since }: VelocitySlide): Promise<number[][]> {
    if (this.down) return Promise.reject(new Error('Connection is closed.'));
    return Promise.resolve(
      windows.map(({ key, member }) => {
        const set = this.sets.get(key) ?? new Map<string, number>();
        set.set(member, score);
        for (const [kept, at] of set) if (at < cutoff) set.delete(kept);
        this.sets.set(key, set);
        this.expiries.set(key, ttlSeconds);
        return since.map((from) => [...set.values()].filter((at) => at >= from).length);
      }),
    );
  }
}
