import { CarrierEcomPlugin } from '@cod/plugin-carrier-ecom';
import { CarrierEcotrackPlugin } from '@cod/plugin-carrier-ecotrack';
import { CarrierElogistiaPlugin } from '@cod/plugin-carrier-elogistia';
import { CarrierOsenPlugin } from '@cod/plugin-carrier-osen';
import { CarrierYalidinePlugin } from '@cod/plugin-carrier-yalidine';
import { CarrierZimouPlugin } from '@cod/plugin-carrier-zimou';

/** One plugin per carrier; each registers its adapter with `CarriersPlugin`. */
export const CARRIER_ADAPTER_PLUGINS = [
  CarrierYalidinePlugin,
  CarrierEcotrackPlugin,
  CarrierElogistiaPlugin,
  // These three only connect (P5.S7).
  CarrierEcomPlugin,
  CarrierZimouPlugin,
  CarrierOsenPlugin,
];
