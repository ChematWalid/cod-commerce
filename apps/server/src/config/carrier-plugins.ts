import { CarrierEcomPlugin } from '@cod/plugin-carrier-ecom';
import { CarrierEcotrackPlugin } from '@cod/plugin-carrier-ecotrack';
import { CarrierElogistiaPlugin } from '@cod/plugin-carrier-elogistia';
import { CarrierMaystroPlugin } from '@cod/plugin-carrier-maystro';
import { CarrierNoestPlugin } from '@cod/plugin-carrier-noest';
import { CarrierOsenPlugin } from '@cod/plugin-carrier-osen';
import { CarrierYalidinePlugin } from '@cod/plugin-carrier-yalidine';
import { CarrierZimouPlugin } from '@cod/plugin-carrier-zimou';
import { CarrierZrPlugin } from '@cod/plugin-carrier-zr';

/** One plugin per carrier; each registers its adapter with `CarriersPlugin`. */
export const CARRIER_ADAPTER_PLUGINS = [
  CarrierYalidinePlugin,
  CarrierEcotrackPlugin,
  CarrierElogistiaPlugin,
  CarrierZrPlugin,
  CarrierMaystroPlugin,
  // These four only connect (P5.S6, P5.S7).
  CarrierNoestPlugin,
  CarrierEcomPlugin,
  CarrierZimouPlugin,
  CarrierOsenPlugin,
];
