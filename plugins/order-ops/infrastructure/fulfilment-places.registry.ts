import { Injectable } from '@nestjs/common';
import type {
  FulfilmentOrigin,
  FulfilmentPlaces,
  FulfilmentPlacesRegistrar,
  FulfilmentStore,
  LeavingGoods,
} from '../domain/ports/fulfilment-places.port';

export const FULFILMENT_PLACES_REGISTRAR = Symbol('FULFILMENT_PLACES_REGISTRAR');

@Injectable()
export class RegisteredFulfilmentPlaces implements FulfilmentPlaces, FulfilmentPlacesRegistrar {
  private places: FulfilmentPlaces | undefined;

  register(places: FulfilmentPlaces): void {
    if (this.places !== undefined) throw new Error('The places of fulfilments are already registered');
    this.places = places;
  }

  async isShortAt(store: FulfilmentStore, goods: LeavingGoods): Promise<boolean> {
    return (await this.places?.isShortAt(store, goods)) ?? false;
  }

  async take(store: FulfilmentStore, fulfilmentId: string, origin: FulfilmentOrigin): Promise<void> {
    await this.places?.take(store, fulfilmentId, origin);
  }

  async changeOrigin(store: FulfilmentStore, fulfilmentId: string, origin: FulfilmentOrigin): Promise<void> {
    await this.places?.changeOrigin(store, fulfilmentId, origin);
  }
}
