import { CodOrderReader } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import { OrderDetailService } from '../../application/detail/order-detail.service';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { TypeOrmCustomFieldStore } from '../custom-fields/custom-field.repository';
import { OrderCustomValues } from '../custom-fields/order-custom-values.adapter';
import { TypeOrmCustomStatusStore } from '../custom-status.repository';
import { TypeOrmManualDiscounts } from '../discounts/manual-discount.repository';
import { CodOrderEditProjection } from '../edit/cod-order-projection.adapter';
import { VendureOrderEditor } from '../edit/vendure-order-editor';
import { TypeOrmOrderCommentStore } from '../order-comment.repository';
import { TypeOrmOrderEventStore } from '../order-event.repository';
import { VendureAdministratorNames } from './administrator-names.adapter';
import { CodOrderAssignmentStates } from './assignment-state.adapter';
import { BAN_CAPABILITY_REGISTRAR, BanCapabilities } from './ban-capability.registry';
import { EXCHANGE_CONFLICT_REGISTRAR, RegisteredExchangeConflicts } from './exchange-conflict.registry';
import { GeoCommuneNames } from './commune-names.adapter';
import { CodOrderSources } from './order-source.adapter';
import { CatalogueVariantNames } from './variant-names.adapter';

/** What the order detail use case is built over, in `inject` order. */
type DetailDeps = [
  CodOrderRows,
  CodOrderEditProjection,
  VendureOrderEditor,
  CodOrderSources,
  CatalogueVariantNames,
  TypeOrmManualDiscounts,
  TypeOrmCustomStatusStore,
  TypeOrmCustomFieldStore,
  OrderCustomValues,
  TypeOrmOrderCommentStore,
  VendureAdministratorNames,
  BanCapabilities,
  GeoCommuneNames,
  CodOrderAssignmentStates,
  TypeOrmOrderEventStore,
  RegisteredExchangeConflicts,
  CodOrderReader,
];

/** The order detail read model over its adapters (D4306, D4308); the edit adapters come from EDIT_PROVIDERS. */
export const DETAIL_PROVIDERS: Provider[] = [
  CodOrderSources,
  CatalogueVariantNames,
  VendureAdministratorNames,
  BanCapabilities,
  GeoCommuneNames,
  CodOrderAssignmentStates,
  { provide: BAN_CAPABILITY_REGISTRAR, useExisting: BanCapabilities },
  RegisteredExchangeConflicts,
  { provide: EXCHANGE_CONFLICT_REGISTRAR, useExisting: RegisteredExchangeConflicts },
  {
    provide: OrderDetailService,
    useFactory: (...deps: DetailDeps) => {
      const [orders, projection, editor, sources, variants, manual, statuses, fields, values, comments] = deps;
      const [, , , , , , , , , , administrators, ban, communes, assignments, events, conflicts, madeOrders] = deps;
      return new OrderDetailService({
        ...{ orders, projection, editor, sources, variants, manual, statuses, fields, values, comments },
        ...{ administrators, ban, communes, assignments, events, conflicts, madeOrders },
      });
    },
    inject: [
      CodOrderRows,
      CodOrderEditProjection,
      VendureOrderEditor,
      CodOrderSources,
      CatalogueVariantNames,
      TypeOrmManualDiscounts,
      TypeOrmCustomStatusStore,
      TypeOrmCustomFieldStore,
      OrderCustomValues,
      TypeOrmOrderCommentStore,
      VendureAdministratorNames,
      BanCapabilities,
      GeoCommuneNames,
      CodOrderAssignmentStates,
      TypeOrmOrderEventStore,
      RegisteredExchangeConflicts,
      CodOrderReader,
    ],
  },
];
