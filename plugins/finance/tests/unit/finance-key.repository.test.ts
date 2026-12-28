import type { TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { FINANCE_ERROR_CODES as C, toBusinessId, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { FinanceKeyRepository } from '../../infrastructure/finance-key.repository';

const TX = { businessId: toBusinessId('9') };

function keysReading(row: object | null): FinanceKeyRepository {
  const rows = {
    inTransaction: () => true,
    insertAbsent: () => Promise.resolve(),
    findOne: () => Promise.resolve(row),
  };
  const repositories = { for: () => rows } as unknown as TenantRepositoryFactory;
  return new FinanceKeyRepository(repositories, { next: () => toSnowflake('1') });
}

describe('reading a claimed key back', () => {
  it('names a missing row as a fault of its own, not as a reused key', async () => {
    await expect(keysReading(null).claim(TX, 'op:1', 'body')).rejects.toMatchObject({ code: 'finance.key-missing' });
  });

  it('refuses the key of another body', async () => {
    const keys = keysReading({ id: '2', bodyHash: 'another body', resultId: null });

    await expect(keys.claim(TX, 'op:1', 'body')).rejects.toMatchObject({ code: C.IDEMPOTENCY_KEY_REUSED });
  });
});
