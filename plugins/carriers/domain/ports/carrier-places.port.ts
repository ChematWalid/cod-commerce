import type { Province } from '@cod/shared';

/** Our own wilayas and communes, for an adapter to find in the carrier's lists. */
export interface CarrierPlaces {
  /** The wilaya with its communes, or undefined for a code that names none. */
  provinceOf(code: string): Promise<Province | undefined>;
  /** Every wilaya with its communes. */
  all(): Promise<readonly Province[]>;
}
