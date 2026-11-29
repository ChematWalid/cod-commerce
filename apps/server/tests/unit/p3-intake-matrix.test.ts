import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { describe, expect, it } from 'vitest';
import { STOREFRONT_ABANDONED_CASES } from '../isolation/cases/storefront-abandoned';
import { STOREFRONT_INTAKE_CASES } from '../isolation/cases/storefront-intake';
import { STOREFRONT_VISITOR_CASES } from '../isolation/cases/storefront-visitors';
import { holdingsOf } from './p3-isolation-fixtures';

type Class = abstract new (...args: never[]) => object;

const REQUEST_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const;

/** Every REST route the controllers of `plugin` declare, as `METHOD /path`. */
function declaredRoutes(plugin: Class): string[] {
  const controllers = (Reflect.getMetadata('controllers', plugin) as Class[] | undefined) ?? [];
  return controllers.flatMap((controller) => {
    const base = Reflect.getMetadata('path', controller) as string;
    return Object.getOwnPropertyNames(controller.prototype).flatMap((name) => {
      const handler = (controller.prototype as Record<string, unknown>)[name];
      const path = Reflect.getMetadata('path', handler as object) as string | undefined;
      if (name === 'constructor' || path === undefined) return [];
      const method = REQUEST_METHODS[Reflect.getMetadata('method', handler as object) as number] ?? 'UNKNOWN';
      return [`${method} /${base}/${path}`];
    });
  });
}

const pair = { attacker: holdingsOf('A'), victim: holdingsOf('B') };

describe('P3 order submit isolation cells (P3.S4a)', () => {
  it('covers every REST route the order intake declares', () => {
    // Act
    const cases = [...STOREFRONT_INTAKE_CASES, ...STOREFRONT_ABANDONED_CASES, ...STOREFRONT_VISITOR_CASES];
    const covered = new Set(cases.map((testCase) => testCase.endpoint));

    // Assert
    expect([...covered].sort()).toEqual(declaredRoutes(OrderIntakePlugin).sort());
  });

  it('names each cell once and refuses, before the guard, the unsigned and forged-header cells', () => {
    // Act
    const ids = STOREFRONT_INTAKE_CASES.map((testCase) => testCase.id);
    const unreached = STOREFRONT_INTAKE_CASES.filter((testCase) => !testCase.reachesGuard);

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
    expect(unreached.map((testCase) => testCase.call(pair).signing.kind)).toEqual(['unsigned', 'signed']);
    expect(unreached.every((testCase) => testCase.expect.kind === 'refused')).toBe(true);
  });

  it("submits the victim's variant, or as the sibling store, only in cells that must match an unknown id", () => {
    // Act
    const reaching = STOREFRONT_INTAKE_CASES.filter((testCase) => {
      if (!testCase.reachesGuard) return false;
      const call = testCase.call(pair);
      const crossStore = call.signing.kind === 'signed' && call.signing.storeId === pair.attacker.siblingStoreId;
      return JSON.stringify(call.body).includes(`"${pair.victim.variantId}"`) || crossStore;
    });

    // Assert
    expect(reaching.map((testCase) => testCase.id).sort()).toEqual([
      'storefront.orders-sibling-store',
      'storefront.orders-victim-variant',
    ]);
    for (const testCase of reaching) {
      if (testCase.expect.kind !== 'matches') throw new Error(`${testCase.id} must match its control`);
      const control = JSON.stringify(testCase.expect.control(pair).body);
      const held = [pair.attacker.variantId, pair.victim.variantId];
      expect(held.filter((id) => control.includes(`"${id}"`))).toEqual([]);
      expect(testCase.expect.status).toBe(409);
    }
  });

  it("signs the body-ids cell for the attacker while its body names the victim's store and business", () => {
    // Arrange
    const testCase = STOREFRONT_INTAKE_CASES.find(
      (candidate) => candidate.id === 'storefront.orders-body-store-ignored',
    );

    // Act
    const call = testCase?.call(pair);

    // Assert
    expect(call?.signing).toEqual({ kind: 'signed', storeId: pair.attacker.storeId });
    expect(call?.body).toMatchObject({ storeId: pair.victim.storeId, businessId: pair.victim.businessId });
    expect(testCase?.expect).toMatchObject({ kind: 'answers', status: 409 });
  });

  it('sends a new device with every submit, so no cell runs into the per-device bucket', () => {
    // Act
    const devices = STOREFRONT_INTAKE_CASES.flatMap((testCase) => [testCase.call(pair), testCase.call(pair)]).map(
      (call) => (call.body as { deviceId: string }).deviceId,
    );

    // Assert
    expect(new Set(devices).size).toBe(devices.length);
  });
});

describe('P3 abandoned checkout isolation cells (P3.S4b)', () => {
  it('names each cell once, refuses the unsigned and forged-header cells before the guard, and never signs as B', () => {
    // Act
    const ids = STOREFRONT_ABANDONED_CASES.map((testCase) => testCase.id);
    const unreached = STOREFRONT_ABANDONED_CASES.filter((testCase) => !testCase.reachesGuard);
    const signedStores = STOREFRONT_ABANDONED_CASES.map((testCase) => testCase.call(pair).signing).flatMap((signing) =>
      signing.kind === 'signed' && signing.storeId !== undefined ? [signing.storeId] : [],
    );

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
    expect(unreached.map((testCase) => testCase.call(pair).signing.kind)).toEqual(['unsigned', 'signed']);
    expect(unreached.every((testCase) => testCase.expect.kind === 'refused')).toBe(true);
    expect(signedStores.every((storeId) => storeId === pair.attacker.storeId)).toBe(true);
  });

  it('sends a new device with every abandoned checkout, so no two cells write one row', () => {
    // Act
    const devices = STOREFRONT_ABANDONED_CASES.flatMap((testCase) => [testCase.call(pair), testCase.call(pair)]).map(
      (call) => (call.body as { deviceId: string }).deviceId,
    );

    // Assert
    expect(new Set(devices).size).toBe(devices.length);
  });
});

describe('P3 visitor tracking isolation cells (P3.S4b)', () => {
  it('names each cell once, refuses the unsigned and forged-header cells before the guard, and never signs as B', () => {
    // Act
    const ids = STOREFRONT_VISITOR_CASES.map((testCase) => testCase.id);
    const unreached = STOREFRONT_VISITOR_CASES.filter((testCase) => !testCase.reachesGuard);
    const signedStores = STOREFRONT_VISITOR_CASES.map((testCase) => testCase.call(pair).signing).flatMap((signing) =>
      signing.kind === 'signed' && signing.storeId !== undefined ? [signing.storeId] : [],
    );

    // Assert
    expect(new Set(ids).size).toBe(ids.length);
    expect(unreached.map((testCase) => testCase.call(pair).signing.kind)).toEqual([
      'unsigned',
      'signed',
      'unsigned',
      'signed',
    ]);
    expect(unreached.every((testCase) => testCase.expect.kind === 'refused')).toBe(true);
    expect(signedStores.every((storeId) => storeId === pair.attacker.storeId)).toBe(true);
  });

  it('sends a new device with every call, so no cell runs into a per-device bucket', () => {
    // Act
    const devices = STOREFRONT_VISITOR_CASES.flatMap((testCase) => [testCase.call(pair), testCase.call(pair)]).map(
      (call) => (call.body as { deviceId: string }).deviceId,
    );

    // Assert
    expect(new Set(devices).size).toBe(devices.length);
  });
});
