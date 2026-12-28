import {
  PackOptionsConvergeFailedError,
  type PackOptionsConvergeReport,
  PackOptionsConvergeService,
} from '@cod/plugin-catalog-packs';
import {
  asOperationContext as asDeliveryPricingContext,
  DeliveryDefaultsConvergeFailedError,
  type DeliveryDefaultsConvergeReport,
  DeliveryDefaultsConvergeService,
} from '@cod/plugin-delivery-pricing';
import {
  asOperationContext as asOrderIntakeContext,
  OrderChannelConvergeFailedError,
  type OrderChannelConvergeReport,
  OrderChannelConvergeService,
} from '@cod/plugin-order-intake';
import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { superadminContext } from '../seed/seed-platform-defaults';
import { CONVERGE_LOG_CONTEXT } from './migrate.constants';

export interface StoresConvergeReport {
  readonly deliveryDefaults: DeliveryDefaultsConvergeReport;
  readonly orderChannels: OrderChannelConvergeReport;
  readonly packOptions: PackOptionsConvergeReport;
}

interface StoreFailure {
  readonly businessId: string;
  readonly storeId: string;
  readonly reason: string;
}

interface StoreStep {
  readonly failedError: abstract new (...args: never[]) => Error & { readonly failures: readonly StoreFailure[] };
  readonly failure: string;
}

async function loggingFailedStores<T>({ failedError, failure }: StoreStep, converge: () => Promise<T>): Promise<T> {
  try {
    return await converge();
  } catch (error: unknown) {
    if (error instanceof failedError) {
      for (const { businessId, storeId, reason } of error.failures) {
        Logger.error(`Store ${storeId} of business ${businessId} ${failure}: ${reason}`, CONVERGE_LOG_CONTEXT);
      }
    }
    throw error;
  }
}

export async function convergeStores(app: INestApplicationContext): Promise<StoresConvergeReport> {
  const ctx = await superadminContext(app);
  const deliveryDefaults = await loggingFailedStores(
    { failedError: DeliveryDefaultsConvergeFailedError, failure: 'failed to link its default delivery fee group' },
    () => app.get(DeliveryDefaultsConvergeService).convergeAll(asDeliveryPricingContext(ctx)),
  );
  const orderChannels = await loggingFailedStores(
    { failedError: OrderChannelConvergeFailedError, failure: 'failed to get its COD order methods' },
    () => app.get(OrderChannelConvergeService).convergeAll(asOrderIntakeContext(ctx)),
  );
  const packOptions = await loggingFailedStores(
    { failedError: PackOptionsConvergeFailedError, failure: 'failed to get the options of its packs' },
    () => app.get(PackOptionsConvergeService).convergeAll(ctx),
  );
  return { deliveryDefaults, orderChannels, packOptions };
}
