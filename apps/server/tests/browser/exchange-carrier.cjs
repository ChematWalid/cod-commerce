'use strict';
/* global __dirname, require */
/* eslint-disable @typescript-eslint/no-require-imports -- a `node --require` preload is CommonJS */
// Test only, for the `exchange` part of browser.yml: `node --require <this> dist/main-api.js` (and main-worker.js) adds
// one carrier that exchanges, so the walk can place, deliver and process an exchange with no real carrier and no
// network. The built server is unchanged; no file under src/ and nothing in the image knows about this one.
const path = require('node:path');
const { Inject } = require('@nestjs/common');
const { PluginCommonModule, VendurePlugin } = require('@vendure/core');
const { CARRIER_ADAPTER_REGISTRAR, CarriersPlugin } = require('@cod/plugin-carriers');

/** A catalogue system no adapter serves yet; its own session's registration would fail this part loudly. */
const SYSTEM = 'zimou';

const adapter = {
  system: SYSTEM,
  capabilities: {
    usesNetwork: false,
    idempotentReference: true,
    validation: false,
    ownLabel: false,
    manualStatus: true,
    undispatch: false,
    webhook: false,
    polling: false,
    prices: false,
    supportsExchange: true,
  },
  form: [],
  validateCredentials: () => Promise.resolve(),
  // The tracking number comes from the reference, so it is the same after a restart and never given twice.
  createParcels: (_account, parcels) =>
    Promise.resolve(
      parcels.map(({ reference }) => ({
        kind: 'accepted',
        reference,
        trackingNumber: `XT-${reference}`,
        carrierParcelId: null,
        awaitingValidation: false,
      })),
    ),
};

class ExchangeCarrierPlugin {
  constructor(registrar) {
    this.registrar = registrar;
  }

  onModuleInit() {
    this.registrar.register(adapter);
  }
}
Inject(CARRIER_ADAPTER_REGISTRAR)(ExchangeCarrierPlugin, undefined, 0);
VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin] })(ExchangeCarrierPlugin);

// The entry points call `buildVendureConfig` through the module object, so replacing it here is what they run.
const configModule = require(path.resolve(__dirname, '../../dist/config/vendure-config'));
const build = configModule.buildVendureConfig;
if (typeof build !== 'function') throw new Error('exchange-carrier: the built buildVendureConfig is missing');

function buildWithExchangeCarrier(env, role) {
  const config = build(env, role);
  // Proves this file's `@cod/plugin-carriers` is the server's own instance.
  if (!config.plugins.includes(CarriersPlugin)) {
    throw new Error('exchange-carrier: the server does not hold this CarriersPlugin');
  }
  return { ...config, plugins: [...config.plugins, ExchangeCarrierPlugin] };
}
configModule.buildVendureConfig = buildWithExchangeCarrier;
if (configModule.buildVendureConfig !== buildWithExchangeCarrier) {
  throw new Error('exchange-carrier: buildVendureConfig cannot be wrapped');
}
