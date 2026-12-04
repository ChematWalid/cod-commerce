import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { OrderStatePair } from '../domain/drift';

/**
 * The platform's read of `cod_order` joined to Vendure's `order` (ADR 0009 Consequences). It crosses businesses on
 * purpose, like the outbox's due scan, and so is allowed raw data access: it selects ids, `businessId` and the two
 * state words only, never a name, phone or address, and writes nothing.
 */
@Injectable()
export class ConsistencyCheckReader {
  constructor(private readonly connection: TransactionalConnection) {}

  /** The next `limit` orders after `afterId` (a `cod_order` id), oldest id first; the keyset keeps every page cheap. */
  async pairsAfter(afterId: string, limit: number): Promise<readonly (OrderStatePair & { id: string })[]> {
    return this.connection.rawConnection.query(
      `SELECT c."id"::text AS "id", c."orderId"::text AS "orderId", c."businessId"::text AS "businessId",
              c."status" AS "codStatus", o."state" AS "vendureState"
         FROM "cod_order" c
         JOIN "order" o ON o."id" = c."orderId"
        WHERE c."id" > $1::bigint
        ORDER BY c."id"
        LIMIT $2`,
      [afterId, limit],
    );
  }
}
