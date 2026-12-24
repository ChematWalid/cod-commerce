import { quietly } from '@cod/shared';
import { metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { DELIVERY_PRICING_LOG_CONTEXT, DELIVERY_PRICING_METER_NAME, STALE_SAVES_METRIC } from '../domain/constants';
import type { StaleFeeGroupError } from '../domain/errors';

/** Counts and logs (the option's id only) a save refused because its prices were stale (issue 360). */
export function recordStaleSave({ groupId }: StaleFeeGroupError): void {
  quietly(() => {
    metrics
      .getMeter(DELIVERY_PRICING_METER_NAME)
      .createCounter(STALE_SAVES_METRIC, { description: 'Pricing saves refused: the option changed since it was read' })
      .add(1);
  });
  Logger.info(JSON.stringify({ event: 'delivery_pricing.save.stale', groupId }), DELIVERY_PRICING_LOG_CONTEXT);
}
