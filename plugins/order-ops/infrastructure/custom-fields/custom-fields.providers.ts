import type { Provider } from '@nestjs/common';
import { CustomFieldsService } from '../../application/custom-fields/custom-fields.service';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { SettingsActivityAdapter } from '../settings-activity.adapter';
import { TypeOrmCustomFieldStore } from './custom-field.repository';
import { OrderCustomValues } from './order-custom-values.adapter';

/** The custom fields use case over its adapters (D4307). */
export const CUSTOM_FIELDS_PROVIDERS: Provider[] = [
  TypeOrmCustomFieldStore,
  OrderCustomValues,
  {
    provide: CustomFieldsService,
    useFactory: (
      orders: CodOrderRows,
      fields: TypeOrmCustomFieldStore,
      values: OrderCustomValues,
      activity: SettingsActivityAdapter,
    ) => new CustomFieldsService({ orders, fields, values, activity }),
    inject: [CodOrderRows, TypeOrmCustomFieldStore, OrderCustomValues, SettingsActivityAdapter],
  },
];
