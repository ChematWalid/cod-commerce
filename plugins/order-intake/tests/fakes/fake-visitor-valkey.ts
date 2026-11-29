import type { StreamEntry, VisitorValkey } from '../../infrastructure/visitor-valkey';

/** An in-memory stand-in for the visitor buffer's Valkey commands, which fails every command while `down`. */
export class FakeVisitorValkey implements VisitorValkey {
  readonly streams = new Map<string, StreamEntry[]>();
  readonly sets = new Map<string, Map<string, number>>();
  readonly expiries = new Map<string, number>();
  down = false;
  private sequence = 0;

  xadd(stream: string, maxLength: number, fields: readonly string[]): Promise<unknown> {
    return this.run(() => {
      this.sequence += 1;
      const id = `${String(Date.now())}-${String(this.sequence)}`;
      const entries = [...(this.streams.get(stream) ?? []), [id, [...fields]] satisfies StreamEntry];
      this.streams.set(stream, entries.slice(-maxLength));
      return id;
    });
  }

  zadd(key: string, score: number, member: string): Promise<unknown> {
    return this.run(() => {
      const set = this.sets.get(key) ?? new Map<string, number>();
      set.set(member, score);
      this.sets.set(key, set);
      return 1;
    });
  }

  expire(key: string, seconds: number): Promise<unknown> {
    return this.run(() => this.expiries.set(key, seconds));
  }

  zremrangebyscore(key: string, below: number): Promise<unknown> {
    return this.run(() => {
      const set = this.sets.get(key);
      for (const [member, score] of set ?? []) if (score < below) set?.delete(member);
      return 0;
    });
  }

  zcard(key: string): Promise<number> {
    return this.run(() => this.sets.get(key)?.size ?? 0);
  }

  xrange(stream: string, count: number): Promise<StreamEntry[]> {
    return this.run(() => (this.streams.get(stream) ?? []).slice(0, count));
  }

  xdel(stream: string, ids: readonly string[]): Promise<unknown> {
    return this.run(() => {
      this.streams.set(
        stream,
        (this.streams.get(stream) ?? []).filter(([id]) => !ids.includes(id)),
      );
      return ids.length;
    });
  }

  private run<T>(command: () => T): Promise<T> {
    if (this.down) return Promise.reject(new Error('Connection is closed.'));
    return Promise.resolve(command());
  }
}
