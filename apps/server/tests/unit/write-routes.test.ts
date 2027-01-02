import { RbacPlugin, RequireJsonGuard } from '@cod/plugin-rbac';
import { APP_GUARD } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { loadEnv, SERVER_ROLES } from '../../src/config/env';
import { buildVendureConfig } from '../../src/config/vendure-config';
import { TEST_ENV } from '../support/deployed-env.fixture';
import { controllersOf, writeRoutesOf } from '../support/write-routes';

const REVIEWED_OTHER_BODIES = ['POST /delivery-fees/:id/import', 'POST /webhooks/:provider/:accountKey'];
const HOW_TO_FIX =
  'A write route takes a body that is not JSON, which a page of another site may send with the session cookie. ' +
  'Take @AcceptsOtherBody() off, or make the route refuse what a form can send and add it to the reviewed list.';
const KNOWN_WRITES = [
  'DELETE /employees/:id',
  'POST /auth/login',
  'POST /catalog/packs/preview',
  'POST /employees/:id/pay',
  'POST /finance/transfers',
  'POST /store/orders',
  'PUT /catalog/collections/:id/products',
];

describe('the write routes of the server (D6363)', () => {
  it.each(SERVER_ROLES)('take JSON only, apart from the reviewed ones, for the %s role', (role) => {
    // Arrange
    const { plugins = [] } = buildVendureConfig(loadEnv({ ...TEST_ENV, ROLE: role }), role);

    // Act
    const writes = writeRoutesOf(controllersOf(plugins));
    const otherBodies = writes.filter(({ takesOnlyJson }) => !takesOnlyJson).map(({ route }) => route);

    // Assert
    expect(writes.map(({ route }) => route)).toEqual(expect.arrayContaining(KNOWN_WRITES));
    expect(otherBodies, HOW_TO_FIX).toEqual(REVIEWED_OTHER_BODIES);
    expect(plugins).toContain(RbacPlugin);
  });

  it('are guarded by a guard of the whole server', () => {
    // Act
    const providers = Reflect.getMetadata('providers', RbacPlugin) as unknown[];

    // Assert
    expect(providers).toContainEqual({ provide: APP_GUARD, useClass: RequireJsonGuard });
  });
});
