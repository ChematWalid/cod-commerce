import { DomainError, ORDER_CARRIER_ERROR_CODES as O } from '@cod/shared';
import { HttpStatus } from '@nestjs/common';
import { type ConfigService, Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { CarriersRestErrorFilter, restStatusOf } from '../../api/error-mapping';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { OrderCarrierRefusalError } from '../../domain/errors';

/** The refusal order-ops' `ActionStores` throws when Postgres aborts an order action on a lock conflict. */
class MoveConflict extends DomainError {
  readonly code = 'order-ops.move-conflict';
}

describe("carriers' REST error mapping", () => {
  it.each([
    [O.LOCATION_NOT_FOUND, HttpStatus.NOT_FOUND],
    [O.LOCATION_UNAVAILABLE, HttpStatus.CONFLICT],
    [O.LOCATION_FORBIDDEN, HttpStatus.FORBIDDEN],
    [O.PARCEL_NOT_BY_HAND, HttpStatus.CONFLICT],
    [O.PARCEL_COUNTED_SINCE, HttpStatus.CONFLICT],
  ])('answers %s with %d, in Arabic and in English', (code, status) => {
    expect(restStatusOf(new OrderCarrierRefusalError(code))).toBe(status);
    for (const texts of [ar, en]) expect(texts.error).toHaveProperty([code.replace('.', '-')]);
  });

  it.each([ar, en])('says how a parcel was settled: by an order of its own, or by hand', (texts) => {
    expect(texts.error['carriers-parcel-answered']).toContain('ownOrder {');
    expect(texts.error['carriers-parcel-answered']).toContain('handledByHand {');
  });

  it("answers 409 for order-ops' move conflict (#607, M10)", () => {
    // Act
    const status = restStatusOf(new MoveConflict('lost'));

    // Assert
    expect(status).toBe(HttpStatus.CONFLICT);
  });

  it('answers and logs a fault of the server without its text (#593)', () => {
    // Arrange: a driver error quotes what the caller sent
    const fault = new Error('invalid input syntax for type bigint: "+213555000111"');
    const logged = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const http = { getRequest: () => ({ url: '/x', path: '/x' }), getResponse: () => ({ status }) };
    const config = { systemOptions: { errorHandlers: [] } } as unknown as ConfigService;

    // Act
    const host = { getType: () => 'http', switchToHttp: () => http };
    new CarriersRestErrorFilter(config).catch(fault, host as never);

    // Assert
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify([json.mock.calls, logged.mock.calls])).not.toContain('+213555000111');
    logged.mockRestore();
  });
});
