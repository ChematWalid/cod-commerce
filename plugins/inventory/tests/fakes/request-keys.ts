import type { ClaimedKey, StockCaller, StockRequest, StockRequests } from '../../domain/ports/stock-desk.port';

export class RequestKeys implements StockRequests {
  private readonly claims = new Map<string, { readonly id: string; readonly sent: string }>();

  constructor(private readonly idPrefix: string) {}

  fresh(): StockRequest {
    return { key: `key ${String(this.claims.size)}`, target: 'batch', body: {} };
  }

  claim(_caller: StockCaller, { key, target, body }: StockRequest): Promise<ClaimedKey> {
    const [earlier, sent] = [this.claims.get(key), JSON.stringify([target, body])];
    if (earlier !== undefined) {
      return Promise.resolve({ id: earlier.id, claim: earlier.sent === sent ? 'repeated' : 'reused' });
    }
    const id = `${this.idPrefix}${String(this.claims.size + 1)}`;
    this.claims.set(key, { id, sent });
    return Promise.resolve({ id, claim: 'first' });
  }
}
