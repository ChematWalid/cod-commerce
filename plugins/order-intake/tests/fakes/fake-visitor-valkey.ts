import type { StreamEntry, VisitorValkey } from '../../infrastructure/visitor-valkey';

/** An in-memory stand-in for the visitor buffer's Valkey commands, which fails every command while `down`. */
export class FakeVisitorValkey implements VisitorValkey {
  readonly streams = new Map<string, StreamEntry[]>();
  readonly sets = new Map<string, Map<string, number>>();
  readonly expiries = new Map<string, number>();
  readonly strings = new Map<string, string>();
  /** What `INFO memory` answers; roomy unless a test fills it. */
  memoryInfo = '# Memory\r\nused_memory:1048576\r\nmaxmemory:1073741824\r\n';
  infoReads = 0;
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

  xrange(stream: string, start: string, count: number): Promise<StreamEntry[]> {
    return this.run(() => {
      const entries = this.streams.get(stream) ?? [];
      const from = start === '-' ? 0 : entries.findIndex(([id]) => `(${id}` === start) + 1;
      return entries.slice(from, from + count);
    });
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

  get(key: string): Promise<string | null> {
    return this.run(() => this.strings.get(key) ?? null);
  }

  set(key: string, value: string, expireSeconds: number): Promise<unknown> {
    return this.run(() => {
      this.strings.set(key, value);
      this.expiries.set(key, expireSeconds);
      return 'OK';
    });
  }

  del(key: string): Promise<unknown> {
    return this.run(() => (this.strings.delete(key) ? 1 : 0));
  }

  infoMemory(): Promise<string> {
    return this.run(() => {
      this.infoReads += 1;
      return this.memoryInfo;
    });
  }

  private run<T>(command: () => T): Promise<T> {
    if (this.down) return Promise.reject(new Error('Connection is closed.'));
    return Promise.resolve(command());
  }
}
