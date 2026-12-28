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
import {
  asOperationContext as asTenancyContext,
  StockLocationConvergeFailedError,
  type StockLocationConvergeReport,
  StockLocationConvergeService,
} from '@cod/plugin-tenancy';
import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { superadminContext } from '../seed/seed-platform-defaults';
import { CONVERGE_LOG_CONTEXT } from './migrate.constants';

function logStoreFailures(error: unknown, what: string): void {
  if (
    error instanceof DeliveryDefaultsConvergeFailedError ||
    error instanceof OrderChannelConvergeFailedError ||
    error instanceof StockLocationConvergeFailedError
  ) {
    for (const { businessId, storeId, reason } of error.failures) {
      Logger.error(`Store ${storeId} of business ${businessId} failed to ${what}: ${reason}`, CONVERGE_LOG_CONTEXT);
    }
  }
}

export async function convergeDeliveryDefaults(app: INestApplicationContext): Promise<DeliveryDefaultsConvergeReport> {
  try {
    const ctx = asDeliveryPricingContext(await superadminContext(app));
    return await app.get(DeliveryDefaultsConvergeService).convergeAll(ctx);
  } catch (error: unknown) {
    logStoreFailures(error, 'link its default delivery fee group');
    throw error;
  }
}

export async function convergeOrderChannels(app: INestApplicationContext): Promise<OrderChannelConvergeReport> {
  try {
    const ctx = asOrderIntakeContext(await superadminContext(app));
    return await app.get(OrderChannelConvergeService).convergeAll(ctx);
  } catch (error: unknown) {
    logStoreFailures(error, 'get its COD order methods');
    throw error;
  }
}

export async function convergeStockLocations(app: INestApplicationContext): Promise<StockLocationConvergeReport> {
  try {
    const ctx = asTenancyContext(await superadminContext(app));
    return await app.get(StockLocationConvergeService).convergeAll(ctx);
  } catch (error: unknown) {
    logStoreFailures(error, 'get its stock location');
    throw error;
  }
}
