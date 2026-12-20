import type { Provider } from '@nestjs/common';
import { CancelReasonsService } from '../application/cancel-reasons.service';
import { CustomStatusesService } from '../application/custom-statuses.service';
import { OrderSettingsService } from '../application/order-settings.service';
import { TypeOrmCancelReasonStore } from './cancel-reason.repository';
import { CancelReasonUsageAdapter } from './cancel-reason-usage.adapter';
import { TypeOrmCustomStatusStore } from './custom-status.repository';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';
import { SettingsActivityAdapter } from './settings-activity.adapter';

const systemClock = (): Date => new Date();

/** The settings use cases (cancel reasons, custom statuses, order settings), plain classes built over the adapters. */
export const SETTINGS_PROVIDERS: Provider[] = [
  CancelReasonUsageAdapter,
  SettingsActivityAdapter,
  {
    provide: CancelReasonsService,
    useFactory: (
      reasons: TypeOrmCancelReasonStore,
      settings: TypeOrmOrderSettingsStore,
      usage: CancelReasonUsageAdapter,
      activity: SettingsActivityAdapter,
    ) => new CancelReasonsService({ reasons, settings, usage, activity, clock: systemClock }),
    inject: [TypeOrmCancelReasonStore, TypeOrmOrderSettingsStore, CancelReasonUsageAdapter, SettingsActivityAdapter],
  },
  {
    provide: CustomStatusesService,
    useFactory: (statuses: TypeOrmCustomStatusStore, activity: SettingsActivityAdapter) =>
      new CustomStatusesService({ statuses, activity }),
    inject: [TypeOrmCustomStatusStore, SettingsActivityAdapter],
  },
  {
    provide: OrderSettingsService,
    useFactory: (settings: TypeOrmOrderSettingsStore, activity: SettingsActivityAdapter) =>
      new OrderSettingsService({ settings, activity }),
    inject: [TypeOrmOrderSettingsStore, SettingsActivityAdapter],
  },
];
