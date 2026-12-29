import type { INestApplication } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';

export async function holding<T>(
  app: INestApplication,
  statement: string,
  id: string,
  work: (letGo: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const holder = app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await holder.connect();
  await holder.startTransaction();
  try {
    await holder.query(statement, [id]);
    return await work(() => holder.commitTransaction());
  } finally {
    if (holder.isTransactionActive) await holder.rollbackTransaction();
    await holder.release();
  }
}
