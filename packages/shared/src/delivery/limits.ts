import { z } from 'zod';
import limitsData from './pricing-limits.json';

const limitsFileSchema = z.strictObject({ pricingOptionsPerStore: z.number().int().positive() });

/** How much delivery pricing one store may keep, read from `limits.json`. */
export const DELIVERY_PRICING_LIMITS = limitsFileSchema.parse(limitsData);
