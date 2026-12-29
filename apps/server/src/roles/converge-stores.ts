import {
  type PackOptionsConvergeFailure,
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

interface StoreStep<F extends StoreFailure> {
  readonly failedError: abstract new (...args: never[]) => Error & { readonly failures: readonly F[] };
  readonly describe: (failure: F) => string;
}

async function loggingFailedStores<T, F extends StoreFailure>(
  { failedError, describe }: StoreStep<F>,
  converge: () => Promise<T>,
): Promise<T> {
  try {
    return await converge();
  } catch (error: unknown) {
    if (error instanceof failedError) {
      for (const failure of error.failures) {
        const { businessId, storeId, reason } = failure;
        const what = describe(failure);
        Logger.error(`Store ${storeId} of business ${businessId} ${what}: ${reason}`, CONVERGE_LOG_CONTEXT);
      }
    }
    throw error;
  }
}

const packFailure = ({ packProductId }: PackOptionsConvergeFailure): string =>
  packProductId === null ? 'failed to open for its packs' : `failed to get the options of pack ${packProductId}`;

export async function convergeStores(app: INestApplicationContext): Promise<StoresConvergeReport> {
  const ctx = await superadminContext(app);
  const deliveryDefaults = await loggingFailedStores(
    {
      failedError: DeliveryDefaultsConvergeFailedError,
      describe: () => 'failed to link its default delivery fee group',
    },
    () => app.get(DeliveryDefaultsConvergeService).convergeAll(asDeliveryPricingContext(ctx)),
  );
  const orderChannels = await loggingFailedStores(
    { failedError: OrderChannelConvergeFailedError, describe: () => 'failed to get its COD order methods' },
    () => app.get(OrderChannelConvergeService).convergeAll(asOrderIntakeContext(ctx)),
  );
  const packOptions = await loggingFailedStores(
    { failedError: PackOptionsConvergeFailedError, describe: packFailure },
    () => app.get(PackOptionsConvergeService).convergeAll(ctx),
  );
  return { deliveryDefaults, orderChannels, packOptions };
}
