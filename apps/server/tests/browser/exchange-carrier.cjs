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

/** A made-up carrier: no real one, so no session's adapter can ever take its place. */
const SYSTEM = 'test-exchange';
const NAMES = { ar: 'ناقل تجريبي', en: 'Test Carrier' };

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

// The server's own catalogue object, which its registry, account service and dashboard list all read: the made-up
// family is added to it before any plugin boots, in the API process and the worker alike.
const cataloguePath = path.join(path.dirname(require.resolve('@cod/plugin-carriers')), 'domain/catalogue');
const { CARRIER_CATALOGUE, parseCatalogue } = require(cataloguePath);
const family = {
  key: SYSTEM,
  names: NAMES,
  systems: [{ key: SYSTEM, names: NAMES, rateLimit: { capacity: 5, windowSeconds: 1 } }],
};
// Throws when the catalogue already lists the key.
parseCatalogue({ families: [...CARRIER_CATALOGUE.families, family] });
CARRIER_CATALOGUE.families.push(family);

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
