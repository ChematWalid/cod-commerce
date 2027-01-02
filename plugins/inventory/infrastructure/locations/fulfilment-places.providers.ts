import { DISPATCH_ORIGINS_REGISTRAR, type DispatchOriginsRegistrar } from '@cod/plugin-carriers';
import { FULFILMENT_PLACES_REGISTRAR, type FulfilmentPlacesRegistrar } from '@cod/plugin-order-ops';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { DispatchOriginsService } from '../../application/locations/dispatch-origins.service';
import { FoundUnits } from '../../application/locations/found-units.service';
import { FulfilmentPlacer } from '../../application/locations/fulfilment-placer.service';
import { LocationBook } from '../../application/locations/location-book.service';
import { PackagingChooser } from '../../application/packaging/packaging-chooser.service';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import { UnitsBack } from '../../application/locations/units-back.service';
import { OriginStock } from '../../application/locations/origin-stock';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { InventoryItemRepository } from '../inventory-item.repository';
import { OrderStockLocksAdapter } from '../order-stock-locks.adapter';
import { VendureShelf } from '../vendure-shelf';
import { CountedProductsQuery } from './counted-products.query';
import { ParcelOriginRepository } from './parcel-origin.repository';
import { PlacedMovesRepository } from './placed-moves.repository';
import { StoreLocationsRepository } from './store-locations.repository';
import { UnitsElsewhereRepository } from './units-elsewhere.repository';

@Injectable()
export class FulfilmentPlacesRegistration implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly placer: FulfilmentPlacer,
    private readonly packaging: PackagingChooser,
    private readonly origins: DispatchOriginsService,
    @Inject(FULFILMENT_PLACES_REGISTRAR) private readonly places: FulfilmentPlacesRegistrar,
    @Inject(DISPATCH_ORIGINS_REGISTRAR) private readonly dispatches: DispatchOriginsRegistrar,
  ) {}

  onModuleInit(): void {
    this.places.register({
      isShortAt: (store, goods) => this.placer.isShortAt(store, goods),
      take: async (store, fulfilmentId, origin) => {
        await this.placer.take(store, fulfilmentId, origin);
        await this.packaging.choose(store, fulfilmentId);
      },
      changeOrigin: (store, fulfilmentId, origin) => this.placer.take(store, fulfilmentId, origin),
    });
    this.dispatches.register(this.origins);
  }
}

type PlacerDependencies = [
  StoreLocationsRepository,
  UnitsElsewhereRepository,
  LocationBook,
  OriginStock,
  PlacedMovesRepository,
];
type OriginsDependencies = [
  StoreLocationsRepository,
  OriginStock,
  PlacedMovesRepository,
  ParcelOriginRepository,
  FoundUnits,
  UnitsBack,
];
type FoundDependencies = [
  PlacedMovesRepository,
  ParcelOriginRepository,
  OrderStockLocksAdapter,
  InventoryItemRepository,
  VendureShelf,
  MovementRecorder,
  ShelfPlacer,
];
type BackDependencies = [...FoundDependencies, CountedProductsQuery];

export const FULFILMENT_PLACES_PROVIDERS: Provider[] = [
  PlacedMovesRepository,
  ParcelOriginRepository,
  {
    provide: OriginStock,
    useFactory: (book: LocationBook, terms: VendureShelf) => new OriginStock({ book, terms }),
    inject: [LocationBook, VendureShelf],
  },
  {
    provide: FulfilmentPlacer,
    useFactory: (...[locations, elsewhere, book, stock, placed]: PlacerDependencies) =>
      new FulfilmentPlacer({ locations, elsewhere, book, stock, placed }),
    inject: [StoreLocationsRepository, UnitsElsewhereRepository, LocationBook, OriginStock, PlacedMovesRepository],
  },
  {
    provide: FoundUnits,
    useFactory: (...[placed, origins, locks, items, shelf, movements, placer]: FoundDependencies) =>
      new FoundUnits({ placed, origins, locks, items, shelf, movements, placer }),
    inject: [
      PlacedMovesRepository,
      ParcelOriginRepository,
      OrderStockLocksAdapter,
      InventoryItemRepository,
      VendureShelf,
      MovementRecorder,
      ShelfPlacer,
    ],
  },
  CountedProductsQuery,
  {
    provide: UnitsBack,
    useFactory: (...[placed, origins, locks, items, shelf, movements, placer, products]: BackDependencies) =>
      new UnitsBack({ placed, origins, locks, items, shelf, movements, placer, products }),
    inject: [
      PlacedMovesRepository,
      ParcelOriginRepository,
      OrderStockLocksAdapter,
      InventoryItemRepository,
      VendureShelf,
      MovementRecorder,
      ShelfPlacer,
      CountedProductsQuery,
    ],
  },
  {
    provide: DispatchOriginsService,
    useFactory: (...[locations, stock, placed, origins, found, back]: OriginsDependencies) =>
      new DispatchOriginsService({ locations, stock, placed, origins, found, back }),
    inject: [
      StoreLocationsRepository,
      OriginStock,
      PlacedMovesRepository,
      ParcelOriginRepository,
      FoundUnits,
      UnitsBack,
    ],
  },
  {
    provide: ShelfPlacer,
    useFactory: (locations: StoreLocationsRepository, book: LocationBook, origins: ParcelOriginRepository) =>
      new ShelfPlacer({ locations, book, origins }),
    inject: [StoreLocationsRepository, LocationBook, ParcelOriginRepository],
  },
  FulfilmentPlacesRegistration,
];
