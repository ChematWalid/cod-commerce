import { describe, expect, it } from 'vitest';
import type { SalaryPaymentRepositoryPort } from '../../domain/ports/salary-payment-repository.port';
import { newId, salaryPayment, scopeA, scopeB } from '../support/builders';
import type { MakeHarness } from './repository-harness';

/** The behaviour every {@link SalaryPaymentRepositoryPort} adapter must have, tenant isolation included. */
export function describeSalaryPaymentRepositoryContract(
  name: string,
  make: MakeHarness<SalaryPaymentRepositoryPort>,
): void {
  describe(`${name} (SalaryPaymentRepositoryPort contract)`, () => {
    it('finds a payment by its idempotency key, in its business only', async () => {
      // Arrange
      const { repo, ctx } = await make();
      const payment = salaryPayment(scopeA, newId());

      // Act
      await repo.insert(ctx, scopeA, payment);

      // Assert
      await expect(repo.findByIdempotencyKey(ctx, scopeA, payment.memberId, payment.idempotencyKey)).resolves.toEqual(
        payment,
      );
      await expect(
        repo.findByIdempotencyKey(ctx, scopeB, payment.memberId, payment.idempotencyKey),
      ).resolves.toBeUndefined();
      await expect(repo.ofMonth(ctx, scopeB, payment.memberId, payment.month)).resolves.toEqual([]);
    });

    it("refuses a second payment of one member under one key, but not another member's", async () => {
      // Arrange
      const { repo, ctx } = await make();
      const payment = salaryPayment(scopeA, newId(), { idempotencyKey: 'click-1' });
      await repo.insert(ctx, scopeA, payment);

      // Act
      await repo.insert(ctx, scopeA, salaryPayment(scopeA, newId(), { idempotencyKey: 'click-1' }));

      // Assert
      await expect(
        repo.insert(ctx, scopeA, salaryPayment(scopeA, payment.memberId, { idempotencyKey: 'click-1' })),
      ).rejects.toThrow();
    });

    it("lists a member's payments of one month", async () => {
      // Arrange
      const { repo, ctx } = await make();
      const memberId = newId();
      const first = salaryPayment(scopeA, memberId);
      const second = salaryPayment(scopeA, memberId, { afterPaymentId: first.id });
      const otherMonth = salaryPayment(scopeA, memberId, { month: '2026-10' });
      for (const payment of [first, second, otherMonth]) await repo.insert(ctx, scopeA, payment);

      // Act
      const payments = await repo.ofMonth(ctx, scopeA, memberId, first.month);

      // Assert
      expect(new Set(payments)).toEqual(new Set([first, second]));
    });

    it('refuses a second first payment of a month, and a second payment after the same one', async () => {
      // Arrange
      const { repo, ctx } = await make();
      const memberId = newId();
      const first = salaryPayment(scopeA, memberId);
      await repo.insert(ctx, scopeA, first);
      await repo.insert(ctx, scopeA, salaryPayment(scopeA, memberId, { afterPaymentId: first.id }));

      // Act
      const secondFirst = repo.insert(ctx, scopeA, salaryPayment(scopeA, memberId));
      await expect(secondFirst).rejects.toThrow();
      const secondAfter = repo.insert(ctx, scopeA, salaryPayment(scopeA, memberId, { afterPaymentId: first.id }));

      // Assert
      await expect(secondAfter).rejects.toThrow();
    });
  });
}
