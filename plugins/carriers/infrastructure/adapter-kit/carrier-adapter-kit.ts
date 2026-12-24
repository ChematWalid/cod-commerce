import { ProvinceReadService } from '@cod/plugin-geo';
import { FeatureFlags } from '@cod/plugin-platform-flags';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { PlatformStoreLookup } from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import type { CarrierPlaces } from '../../domain/ports/carrier-places.port';
import type { CarrierProducts } from '../../domain/ports/carrier-products.port';
import type { CreateGate } from '../../domain/ports/create-gate.port';
import { adapterSignals } from './adapter.signals';
import { CarrierApi, type CarrierApiOptions } from './carrier-api';
import { FlagCreateGate } from './flag-create-gate';
import { GeoCarrierPlaces } from './geo-carrier-places';
import { StoreCarrierProducts } from './store-carrier-products';

/** What a carrier plugin builds its adapter from (P5.S6), so that it needs none of these plugins itself. */
@Injectable()
export class CarrierAdapterKit {
  readonly places: CarrierPlaces;
  /** Of an experimental adapter: asked before every create. */
  readonly gate: CreateGate;
  readonly signals = adapterSignals;

  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    @Inject(ProvinceReadService) provinces: ProvinceReadService,
    @Inject(RateLimiter) private readonly pace: RateLimiter,
    @Inject(FeatureFlags) flags: FeatureFlags,
    @Inject(PlatformStoreLookup) stores: PlatformStoreLookup,
    /** For a carrier that wants its own product per order line. */
    @Inject(StoreCarrierProducts) readonly products: CarrierProducts,
  ) {
    this.places = new GeoCarrierPlaces(provinces);
    this.gate = new FlagCreateGate(flags, stores);
  }

  /** The client of one system, whose memory no other system shares. */
  api(options: Omit<CarrierApiOptions, 'signals' | 'pace' | 'now' | 'wait'>): CarrierApi {
    return new CarrierApi({ ...options, signals: this.signals, pace: this.pace, now: Date.now });
  }
}
