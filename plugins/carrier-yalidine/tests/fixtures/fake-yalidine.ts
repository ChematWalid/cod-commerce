import type { CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import {
  clientWith,
  FakeCarrierSite,
  type Reply,
} from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { YALIDINE_LOGIN } from '../../infrastructure/yalidine.providers';

export { type Asked, paceOf, type Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
export { FakeCarrierSite as FakeYalidine };

export const listed = (data: readonly unknown[]): Reply => ({
  json: { has_more: false, total_data: data.length, data, links: {} },
});

export const SYSTEM = 'yalidine';
export const TOKEN = 'synthetic-token';

export const accountOf = (over: Partial<CarrierAccountView> = {}): CarrierAccountView => ({
  accountId: '7',
  system: SYSTEM,
  autoValidate: false,
  credentials: { apiId: 'synthetic-id', apiToken: TOKEN },
  config: { departureWilaya: '16' },
  ...over,
});

/** The real client signed in at Yalidine, on a clock the test moves. */
export const apiWith = (over: Partial<CarrierApiOptions> = {}) =>
  clientWith({ system: SYSTEM, baseUrl: 'https://api.example.dz/v1', ...YALIDINE_LOGIN, ...over });
