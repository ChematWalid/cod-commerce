import { PLATFORM_CURRENCY_CODE, type TenantScope } from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import type { PaidSalary } from '../../domain/ports/salaries.port';
import type { CostPorts } from './cost-ports';

export class BookSalaryService {
  constructor(private readonly ports: Pick<CostPorts, 'keys' | 'wallets' | 'salaries' | 'ledger'>) {}

  async book(tx: TenantScope, { paidAt, ...salary }: PaidSalary): Promise<'posted' | 'repeated' | 'ignored'> {
    if (salary.amount === 0) return 'ignored';
    const { keys, wallets, salaries, ledger } = this.ports;
    const key = `salary:${salary.paymentId}`;
    if (!(await keys.claim(tx, key)).isNew) return 'repeated';
    const { id: walletId } = await wallets.ensureDefault(tx);
    const groupId = await salaries.book(tx, { ...salary, paidOn: todayOf(paidAt), walletId });
    await ledger.postToOpenWallet(tx, {
      ...{ walletId, type: 'salary', amount: -salary.amount, currency: PLATFORM_CURRENCY_CODE },
      ...{ occurredAt: paidAt, groupId },
    });
    await keys.settle(tx, key, groupId);
    return 'posted';
  }
}
