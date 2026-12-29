import { CarrierShipments, ParcelActions, ParcelRepository } from '@cod/plugin-carriers';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { ParcelActionViewsService } from '../application/parcel-action-views.service';
import { ParcelEligibility } from '../application/parcel-eligibility';
import { RefreshService } from '../application/refresh.service';
import { StartParcelActionsService } from '../application/start-parcel-actions.service';
import { UndispatchService } from '../application/undispatch.service';
import { ValidateService } from '../application/validate.service';
import type { ParcelCarrier, ParcelCarriers } from '../domain/ports/parcel-actions.port';
import { ActionReachAdapter } from './action-reach.adapter';
import { ParcelActionRulesBootstrap } from './parcel-action-rules-bootstrap';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';
import { trackingSignals } from './tracking.signals';
import { UndispatchedOrdersAdapter } from './undispatched-orders.adapter';

const now = (): Date => new Date();

const carriersOf = (shipments: CarrierShipments): ParcelCarriers => ({
  of: async (scope, accountIds) => {
    const found = new Map<string, ParcelCarrier>();
    // One by one: they share the transaction's one connection.
    for (const id of new Set(accountIds)) {
      const carrier = await shipments.of(scope, id);
      if (carrier !== null) found.set(id, carrier);
    }
    return found;
  },
});

const RULES: Provider[] = [
  {
    provide: ParcelEligibility,
    useFactory: (parcels: ParcelRepository, shipments: CarrierShipments) =>
      new ParcelEligibility(parcels, carriersOf(shipments)),
    inject: [ParcelRepository, CarrierShipments],
  },
  {
    provide: UndispatchService,
    useFactory: (eligibility: ParcelEligibility, parcels: ParcelRepository, orders: UndispatchedOrdersAdapter) =>
      new UndispatchService({ eligibility, parcels, orders, signals: trackingSignals, now }),
    inject: [ParcelEligibility, ParcelRepository, UndispatchedOrdersAdapter],
  },
  {
    provide: ValidateService,
    useFactory: (eligibility: ParcelEligibility, events: ApplyParcelEventService) =>
      new ValidateService(eligibility, events),
    inject: [ParcelEligibility, ApplyParcelEventService],
  },
  {
    provide: RefreshService,
    useFactory: (eligibility: ParcelEligibility, events: ApplyParcelEventService, parcels: ParcelRepository) =>
      new RefreshService(eligibility, events, trackingSignals, parcels),
    inject: [ParcelEligibility, ApplyParcelEventService, ParcelRepository],
  },
];

const STARTER: Provider = {
  provide: StartParcelActionsService,
  // eslint-disable-next-line max-params -- Nest factory: one argument per collaborator
  useFactory: (
    reach: ActionReachAdapter,
    parcels: ParcelRepository,
    shipments: CarrierShipments,
    orders: TrackedOrdersAdapter,
    queued: ParcelActions,
    undispatch: UndispatchService,
    validate: ValidateService,
    refresh: RefreshService,
  ) =>
    new StartParcelActionsService<RequestContext>({
      reach,
      parcels,
      carriers: carriersOf(shipments),
      orders,
      queued,
      rules: { undispatch, validate, refresh },
      signals: trackingSignals,
      now,
    }),
  inject: [
    ActionReachAdapter,
    ParcelRepository,
    CarrierShipments,
    TrackedOrdersAdapter,
    ParcelActions,
    UndispatchService,
    ValidateService,
    RefreshService,
  ],
};

/** Undispatch, validate and refresh: their rules for the worker, the request side and the poll. */
export const PARCEL_ACTION_PROVIDERS: Provider[] = [
  ActionReachAdapter,
  UndispatchedOrdersAdapter,
  ...RULES,
  STARTER,
  {
    provide: ParcelActionViewsService,
    useFactory: (reach: ActionReachAdapter, queued: ParcelActions, parcels: ParcelRepository) =>
      new ParcelActionViewsService<RequestContext>(reach, queued, parcels),
    inject: [ActionReachAdapter, ParcelActions, ParcelRepository],
  },
  ParcelActionRulesBootstrap,
];
