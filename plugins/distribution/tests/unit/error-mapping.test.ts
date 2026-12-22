import { DomainError } from '@cod/shared';
import { HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { restStatusOf } from '../../api/error-mapping';

/** The refusal order-ops' `ActionStores` throws when Postgres aborts a manual assignment on a lock conflict. */
class MoveConflict extends DomainError {
  readonly code = 'order-ops.move-conflict';
}

describe("distribution's REST error mapping", () => {
  it("answers 409 for order-ops' move conflict (#607, M10)", () => {
    // Act
    const status = restStatusOf(new MoveConflict('lost'));

    // Assert
    expect(status).toBe(HttpStatus.CONFLICT);
  });
});
