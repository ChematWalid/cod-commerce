import type { IntakeHoldReason, Quote } from '@cod/shared';
import type { IntakeTransactionPorts } from '../../application/intake-transaction';
import { OrderGoodsWriter } from '../../application/order-goods.writer';
import type { IntakeClaim, TokenVerdict } from '../../domain/intake';
import type { CodOrderStore } from '../../domain/ports/cod-order-store.port';
import type { NewCodOrderItemComponent } from '../../domain/order-goods';
import type { InFlightMarkerPort } from '../../domain/ports/intake-effects.port';
import type { IntakeHoldStore } from '../../domain/ports/intake-hold-store.port';
import type { IntakeGuardsPort } from '../../domain/ports/intake-guards.port';
import type { IntakePricingPort } from '../../domain/ports/intake-pricing.port';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import type { OrderWriterPort } from '../../domain/ports/order-writer.port';
import { aQuote } from './intake-fixtures';

/** The steps the fakes saw, in call order. */
export type StepLog = string[];

/** A context that stands for the request's and the transaction's alike. */
export const A_CONTEXT = asOperationContext({});

/** An in-flight marker that never sees a twin copy (#334): every copy is held as it was before. */
export const NO_TWIN: InFlightMarkerPort = {
  enter: () => Promise.resolve(),
  leave: () => Promise.resolve(),
  twinInFlight: () => Promise.resolve(false),
};

/** A read model with no claim and an empty buyer history, recording each call. */
export function recordingOrders(steps: StepLog, claim: IntakeClaim | null = null): CodOrderStore {
  return {
    findClaim: () => {
      steps.push('findClaim');
      return Promise.resolve(claim);
    },
    buyerSnapshot: () => {
      steps.push('buyerSnapshot');
      return Promise.resolve({ orderCount: 0, uses: new Map() });
    },
    insertOrder: () => {
      steps.push('insertCodOrder');
      return Promise.resolve('5100000000000000001');
    },
    bumpCounter: () => {
      steps.push('bumpCounter');
      return Promise.resolve();
    },
  };
}

/** A Vendure order writer that builds every order at its total, recording each step. */
export function recordingWriter(steps: StepLog): OrderWriterPort {
  const step = (name: string) => () => {
    steps.push(name);
    return Promise.resolve();
  };
  return {
    ensureGuest: () => {
      steps.push('ensureGuest');
      return Promise.resolve('11');
    },
    openOrder: () => {
      steps.push('openOrder');
      return Promise.resolve('21');
    },
    setContents: step('setContents'),
    arrangeOrder: (_ctx, _orderId, request) => {
      steps.push('arrangeOrder');
      return Promise.resolve({ orderId: '21', totalWithTax: request.total, productIds: {}, productNames: [] });
    },
    addCodPayment: step('addCodPayment'),
    transitionPending: step('transitionPending'),
    setOrderNumber: step('setOrderNumber'),
  };
}

/** The id the recording hold store gives every hold. */
export const A_HOLD_ID = '5200000000000000001';

/** A hold store that records each insert and each deletion with the id it was given. */
export function recordingHolds(steps: StepLog): IntakeHoldStore {
  return {
    insert: () => {
      steps.push('insertHold');
      return Promise.resolve(A_HOLD_ID);
    },
    delete: (_ctx, _scope, holdId) => {
      steps.push(`deleteHold:${holdId}`);
      return Promise.resolve(true);
    },
  };
}

export const A_PACKED_PRODUCT = { productId: '71', listPrice: 2_000 };

/** The real goods writer over a catalogue that knows every variant; `recorded` receives the rows. */
export const recordingGoods = (steps: StepLog, recorded: NewCodOrderItemComponent[] = []): OrderGoodsWriter =>
  new OrderGoodsWriter({
    products: { of: (_ctx, ids) => Promise.resolve(new Map(ids.map((id) => [id, A_PACKED_PRODUCT]))) },
    components: {
      insert: (_ctx, components) => {
        steps.push('insertComponents');
        recorded.push(...components);
        return Promise.resolve();
      },
    },
  });

function countingIds(): IntakeTransactionPorts['ids'] {
  let last = 0;
  return { next: () => String((last += 1)) };
}

/** Every port of the intake transaction, recording into `steps`; the read model finds `claim` (none by default). */
export function recordingTransactionPorts(steps: StepLog, claim: IntakeClaim | null = null): IntakeTransactionPorts {
  return {
    transactions: {
      run: (ctx, _scope, work) =>
        work({
          ctx,
          lockQuote: () => {
            steps.push('lockQuote');
            return Promise.resolve();
          },
          lockBuyer: () => {
            steps.push('lockBuyer');
            return Promise.resolve();
          },
        }),
    },
    orders: recordingOrders(steps, claim),
    holds: recordingHolds(steps),
    writer: recordingWriter(steps),
    goods: recordingGoods(steps),
    ids: countingIds(),
    numbers: {
      next: () => {
        steps.push('nextOrderNumber');
        return Promise.resolve('#00000001');
      },
    },
    usage: {
      recordOrderUses: () => {
        steps.push('recordOfferUses');
        return Promise.resolve(true);
      },
    },
    events: {
      add: () => {
        steps.push('addOutbox');
        return Promise.resolve();
      },
    },
    abandoned: {
      markConverted: () => {
        steps.push('markConverted');
        return Promise.resolve();
      },
      markOnHold: () => {
        steps.push('markOnHold');
        return Promise.resolve();
      },
      reopen: () => {
        steps.push('reopen');
        return Promise.resolve();
      },
    },
    carriers: { defaultOf: () => Promise.resolve(null) },
    products: { problemsOf: () => Promise.resolve([]) },
    packOrders: { placed: () => Promise.resolve() },
  };
}

/** What {@link recordingGuards} finds: the client buckets over, the store bucket over and Turnstile's holds. */
export interface GuardFindings {
  readonly overBuckets?: readonly IntakeHoldReason[];
  readonly overStore?: readonly IntakeHoldReason[];
  readonly challengeHolds?: readonly IntakeHoldReason[];
}

/** Buckets and a Turnstile that find `findings` (nothing by default), recording each call. */
export function recordingGuards(steps: StepLog, findings: GuardFindings = {}): IntakeGuardsPort {
  const { overBuckets = [], overStore = [], challengeHolds = [] } = findings;
  return {
    consumeClientBuckets: () => {
      steps.push('consumeClientBuckets');
      return Promise.resolve(overBuckets);
    },
    consumeStoreBucket: () => {
      steps.push('consumeStoreBucket');
      return Promise.resolve(overStore);
    },
    challenge: () => {
      steps.push('challenge');
      return Promise.resolve({ holdReasons: challengeHolds, signals: [] });
    },
  };
}

/** Pricing that answers `verdict` for every token and {@link aQuote} for every fresh quote, recording each call. */
export function recordingPricing(
  steps: StepLog,
  verdict: TokenVerdict,
  quoteNow: () => Quote = aQuote,
): IntakePricingPort {
  return {
    verify: () => {
      steps.push('verify');
      return Promise.resolve(verdict);
    },
    verifySignature: () => {
      steps.push('verifySignature');
      return verdict;
    },
    quote: (_ctx, _scope, _request, mode) => {
      steps.push(`quote:${mode}`);
      return Promise.resolve(quoteNow());
    },
  };
}
