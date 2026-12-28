import type { Provider } from '@nestjs/common';
import { AdjustStockService } from '../application/adjust-stock.service';
import { CountStockService } from '../application/count-stock.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { StockItemViews } from '../application/stock-item-views';
import { StockItemWriter } from '../application/stock-item-writer';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { CatalogStockProducts } from './catalog-stock-products';
import { InventoryItemRepository } from './inventory-item.repository';
import { OpenShipmentsQuery } from './open-shipments.query';
import { StockActivityAdapter } from './stock-activity.adapter';
import { StockRequestKeyRepository } from './stock-request-key.repository';
import { VendureShelf } from './vendure-shelf';

const STOCK_DESK_PORTS = Symbol('STOCK_DESK_PORTS');

type PortDependencies = [
  CatalogStockProducts,
  VendureShelf,
  InventoryItemRepository,
  StockActivityAdapter,
  OpenShipmentsQuery,
  StockRequestKeyRepository,
];

export const STOCK_DESK_PROVIDERS: Provider[] = [
  CatalogStockProducts,
  StockActivityAdapter,
  OpenShipmentsQuery,
  StockRequestKeyRepository,
  {
    provide: STOCK_DESK_PORTS,
    useFactory: (...[products, shelf, items, activity, shipments, requests]: PortDependencies): StockDeskPorts => ({
      products,
      shelf,
      items,
      activity,
      shipments,
      requests,
    }),
    inject: [
      CatalogStockProducts,
      VendureShelf,
      InventoryItemRepository,
      StockActivityAdapter,
      OpenShipmentsQuery,
      StockRequestKeyRepository,
    ],
  },
  {
    provide: StockItemWriter,
    useFactory: (ports: StockDeskPorts, recorder: MovementRecorder) => new StockItemWriter(ports, recorder),
    inject: [STOCK_DESK_PORTS, MovementRecorder],
  },
  {
    provide: CountStockService,
    useFactory: (ports: StockDeskPorts, writer: StockItemWriter) => new CountStockService(ports, writer),
    inject: [STOCK_DESK_PORTS, StockItemWriter],
  },
  {
    provide: AdjustStockService,
    useFactory: (ports: StockDeskPorts, writer: StockItemWriter) => new AdjustStockService(ports, writer),
    inject: [STOCK_DESK_PORTS, StockItemWriter],
  },
  {
    provide: StockItemViews,
    useFactory: (ports: StockDeskPorts) => new StockItemViews(ports),
    inject: [STOCK_DESK_PORTS],
  },
];
