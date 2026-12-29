import { DISPATCH_ROUTES, type PermissionKey } from '@cod/shared';
import { expect } from 'vitest';
import { CARRIER_SWEEP, UNKNOWN_ROWS } from '../isolation/carriers-sweep';
import { asOwner, type SeededCarriers, seedCarriers } from '../isolation/carriers-world';
import { EXPERIMENTAL_CARRIERS, expectCarrierClosed } from '../isolation/experimental-carrier';
import { ownChannel } from '../isolation/matrix';
import { E2E_PORTS } from './support/ports';
import { describeP5Sweep } from './support/p5-sweep-suite';

/** Every key a carriers route asks for, and what reaching an order needs. */
const EVERY_GRANT: readonly PermissionKey[] = [
  'delivery.carriers.view',
  'delivery.carriers.connect',
  'delivery.carriers.edit',
  'delivery.carriers.delete',
  'orders.dispatch',
  'orders.parcels.settle-doubt',
  'orders.view',
  'orders.view-all',
];

/** P5.S1's isolation matrix: every carriers route (`carriers-sweep.ts`). */
describeP5Sweep<SeededCarriers>(
  'P5 isolation: carriers accounts, batches and parcels stay inside their business and stores',
  {
    suite: 'p5-carriers-isolation',
    port: E2E_PORTS.p5CarriersIsolation,
    sweep: CARRIER_SWEEP,
    grants: EVERY_GRANT,
    unknownRows: { ...UNKNOWN_ROWS, accountName: 'no such account' },
    // A batch of refusals only names no parcel.
    statements: {
      accounts: 'SELECT * FROM carrier_account WHERE "businessId" = ANY($1::bigint[]) ORDER BY id',
      parcels: 'SELECT * FROM parcel WHERE "businessId" = ANY($1::bigint[]) ORDER BY id',
      orders: 'SELECT * FROM cod_order WHERE "businessId" = ANY($1::bigint[]) ORDER BY id',
      batches:
        'SELECT * FROM dispatch_batch WHERE "businessId" = ANY($1::bigint[]) AND cardinality("parcelIds") > 0 ORDER BY id',
    },
    seed: ({ app, ports, http }, business) => seedCarriers(app, ports, http, business),
    ownReads: async ({ http, business, own, theirs }) => {
      const preflight = await asOwner(http, business, 'POST', {
        path: DISPATCH_ROUTES.preflight,
        body: { ids: [own.orderId], agentId: own.accountId },
      });
      expect(preflight['preflightFailures']).toEqual([]);
      // The dialog's read is a POST: of one own and one foreign order it answers the own one alone.
      const shown = await asOwner(http, business, 'POST', {
        path: DISPATCH_ROUTES.orders,
        body: { ids: [own.orderId, theirs.orderId] },
      });
      expect(shown).toEqual([expect.objectContaining({ id: own.orderId })]);
      for (const carrier of EXPERIMENTAL_CARRIERS) {
        await expectCarrierClosed(carrier, (method, { path, body }) =>
          http.send({ method, path, body, caller: business.owner, channel: ownChannel(business) }),
        );
      }
    },
  },
);
