import type { TenantRepository } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { In } from 'typeorm';
import type { Correction } from '../../domain/costs/correction';
import { correctionsByBooked } from './correction-rows';
import type { ExpenseEntryEntity } from './expense-entry.entity';

export async function correctionsAbout(
  entries: TenantRepository<ExpenseEntryEntity>,
  scope: TenantScope,
  booked: readonly ExpenseEntryEntity[],
): Promise<(bookedId: string) => readonly Correction[]> {
  const corrections = await entries.find(scope, {
    where: { aboutEntryId: In(booked.map(({ id }) => id)) },
    order: { createdAt: 'ASC', id: 'ASC' },
  });
  return correctionsByBooked(corrections, ({ aboutEntryId }) => aboutEntryId);
}
