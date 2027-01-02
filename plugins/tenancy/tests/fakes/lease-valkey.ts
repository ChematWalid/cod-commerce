interface StoredValue {
  readonly value: string;
  readonly expiresAt: number;
}

const NEVER = Number.POSITIVE_INFINITY;

export class LeaseValkey {
  private readonly stored = new Map<string, StoredValue>();

  constructor(private readonly now: () => number) {}

  eval(
    script: string,
    _keyCount: number,
    ...sent: [lease: string, usedUntil: string, owner: string, ...values: number[]]
  ): Promise<number> {
    const [lease, usedUntil, owner, ...values] = sent;
    if (script.includes("'NX'")) return Promise.resolve(this.acquire(lease, usedUntil, owner, values));
    if (this.get(lease) !== owner) return Promise.resolve(0);
    if (script.includes("'del'")) return Promise.resolve(this.release(lease, usedUntil, values));
    return Promise.resolve(this.renew(lease, usedUntil, owner, values));
  }

  disconnect(): Promise<void> {
    return Promise.resolve();
  }

  private acquire(lease: string, usedUntil: string, owner: string, values: readonly number[]): number {
    const [ttl = 0, startsAt = 0, mayUseUntil = 0] = values;
    if (this.markOf(usedUntil) >= startsAt || this.get(lease) !== undefined) return 0;
    this.put(lease, owner, this.now() + ttl);
    this.put(usedUntil, String(mayUseUntil), NEVER);
    return 1;
  }

  private renew(lease: string, usedUntil: string, owner: string, values: readonly number[]): number {
    const [ttl = 0, mayUseUntil = 0] = values;
    this.put(lease, owner, this.now() + ttl);
    this.put(usedUntil, String(Math.max(mayUseUntil, this.markOf(usedUntil))), NEVER);
    return 1;
  }

  private release(lease: string, usedUntil: string, [lastUsed = 0]: readonly number[]): number {
    this.stored.delete(lease);
    this.put(usedUntil, String(lastUsed), NEVER);
    return 1;
  }

  private markOf(usedUntil: string): number {
    return Number(this.get(usedUntil) ?? -1);
  }

  private get(key: string): string | undefined {
    const found = this.stored.get(key);
    return found === undefined || found.expiresAt <= this.now() ? undefined : found.value;
  }

  private put(key: string, value: string, expiresAt: number): void {
    this.stored.set(key, { value, expiresAt });
  }
}
