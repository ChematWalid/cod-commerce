import { LEDGER_TYPES } from '@cod/shared';
import { expect, it } from 'vitest';
import { AT, together } from '../../../finance/tests/fakes/money-rows';
import { financeKit } from '../../../finance/tests/integration/finance-kit';
import { A, B, given, line, order, rent } from '../fakes/view-cases';
import { walletEntry } from '../fakes/wallet-entries';
import { figuresKit } from './view-figures-kit';

const { products, report } = figuresKit(financeKit(1022).sql);

const sold = given([order([line(A, 2_000), line(B, 1_000)], { costs: { [A]: 400, [B]: 100 } })], {}, rent(300));

it.each(LEDGER_TYPES)('a wallet entry of type %s moves money and no profit', async (type) => {
  const moved = together(sold, { wallet_transaction: [walletEntry(type, -7_000, AT)] });

  expect([await report(moved), await products(moved)]).toEqual([await report(sold), await products(sold)]);
});
