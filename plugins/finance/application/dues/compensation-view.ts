import type { CompensationView } from '@cod/shared';
import type { ListedCompensation } from './compensation-list.service';
import { dueEntryView } from './due-entry-view';

export const compensationView = (listed: ListedCompensation): CompensationView => ({
  ...{ id: listed.id, storeId: listed.storeId, codOrderId: listed.codOrderId, orderNumber: listed.orderNumber },
  ...{ parcelId: listed.parcelId, carrierAccountId: listed.carrierAccountId, lostAt: listed.dueAt.toISOString() },
  ...{ state: listed.state, isReversed: listed.isReversed, amount: listed.amount, received: listed.received },
  ...{ givenBack: listed.givenBack, kept: listed.kept, left: listed.left },
  ...(listed.goodsCost === undefined ? {} : { goodsCost: listed.goodsCost }),
  entries: listed.entries.map(dueEntryView),
});
